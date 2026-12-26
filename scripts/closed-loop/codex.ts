import path from "node:path";
import { zstdDecompressSync } from "node:zlib";

/** Codex が古い記録を圧縮するときに、元のファイル名へ足す拡張子。 */
export const COMPRESSED_SUFFIX = ".zst";

/** 展開を許す大きさの上限（バイト）。壊れた記録や細工された記録が、メモリを使い切るのを防ぐ。 */
const MAX_TRANSCRIPT_BYTES = 256 * 1024 * 1024;

export type CodexCounts = {
  readonly humanPrompts: number;
  readonly toolCalls: number;
  readonly toolFailures?: number;
  readonly interrupts: number;
};

type SessionWindow = {
  readonly id: string;
  readonly from: number;
  readonly to: number;
  readonly ownsDirectory: (cwd: string) => boolean;
};

type RolloutRecord = {
  readonly type?: unknown;
  readonly payload?: unknown;
  readonly timestamp?: unknown;
  readonly id?: unknown;
  readonly cwd?: unknown;
  readonly is_error?: unknown;
  readonly output?: unknown;
  readonly text?: unknown;
};

/**
 * JSON の値からレコードを判別する。
 * @param value - デコード直後の値
 * @returns フィールドを読める場合は true
 */
function isRecord(value: unknown): value is RolloutRecord {
  return typeof value === "object" && value !== null;
}

/**
 * フィールドを持つ値を取り出す。
 * @param value - ログの行またはペイロード
 * @returns フィールドを読める値
 */
function object(value: unknown): RolloutRecord | undefined {
  return isRecord(value) ? value : undefined;
}

/**
 * 記録を一行読む。
 * @param line - ローカル記録の一行
 * @returns 解釈できたレコード
 */
function parse(line: string): RolloutRecord | undefined {
  try {
    return object(JSON.parse(line));
  } catch {
    return undefined;
  }
}

/**
 * 記録のパスが指定した保管先の JSONL か、それを圧縮したものか判定する。
 * @param directory - 許可した保管先
 * @param file - 記録への絶対パス
 * @returns 保管先の配下にある JSONL か、その圧縮版なら true
 */
export function isCodexTranscriptPath(directory: string, file: string): boolean {
  const relative = path.relative(directory, file);
  return (
    path.isAbsolute(file) &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative) &&
    path.extname(path.basename(relative, COMPRESSED_SUFFIX)) === ".jsonl"
  );
}

/**
 * 記録の中身を文字列にする。
 * @param file - 記録のパス。圧縮されているかを拡張子で見分ける
 * @param bytes - 記録ファイルの中身
 * @param limit - 展開後の大きさの上限（バイト）
 * @returns 記録の本文
 * @throws 圧縮された記録が壊れている場合と、展開後の大きさが上限を超える場合
 */
export function decodeCodexTranscript(
  file: string,
  bytes: Buffer,
  limit = MAX_TRANSCRIPT_BYTES,
): string {
  if (!file.endsWith(COMPRESSED_SUFFIX)) return bytes.toString("utf8");
  return zstdDecompressSync(bytes, {
    maxOutputLength: limit,
    rejectGarbageAfterEnd: true,
  }).toString("utf8");
}

/**
 * 結果に明示されたツールの成否を取り出す。
 * @param payload - 結果のペイロード
 * @returns 成功なら true、失敗なら false、成否が不明なら undefined
 */
function toolResult(payload: RolloutRecord): boolean | undefined {
  if (typeof payload.is_error === "boolean") return !payload.is_error;
  const raw = Array.isArray(payload.output) ? object(payload.output[0])?.text : payload.output;
  if (typeof raw !== "string") return undefined;
  if (raw.startsWith("Script failed")) return false;
  if (raw.startsWith("Script completed")) return true;
  return undefined;
}

/**
 * 観測に使うツールイベントの種別を得る。
 * @param payload - 応答イベントのペイロード
 * @returns 呼び出しまたは観測できた成否
 */
function responseKind(payload: RolloutRecord): "call" | "success" | "failure" | undefined {
  if (payload.type === "function_call" || payload.type === "custom_tool_call") return "call";
  if (payload.type !== "function_call_output" && payload.type !== "custom_tool_call_output") {
    return undefined;
  }
  const ok = toolResult(payload);
  if (ok === undefined) return undefined;
  return ok ? "success" : "failure";
}

/**
 * 記録の先頭にあるメタデータで観測対象のセッションを確認する。
 * @param header - 記録の先頭行
 * @param window - セッション ID と作業ツリーの判定を持つ観測窓
 * @returns セッションと作業ツリーが一致する場合は true
 */
function matchesSession(header: RolloutRecord | undefined, window: SessionWindow): boolean {
  const meta = object(header?.payload);
  return (
    header?.type === "session_meta" &&
    meta?.id === window.id &&
    typeof meta.cwd === "string" &&
    window.ownsDirectory(meta.cwd)
  );
}

/**
 * ログの時刻と観測窓の境界を比較する。
 * @param timestamp - 記録に含まれる時刻
 * @param window - エポック秒で表す観測窓
 * @returns 開始時刻以上かつ終了時刻未満の場合は true
 */
function isWithinWindow(timestamp: unknown, window: SessionWindow): boolean {
  if (typeof timestamp !== "string") return false;
  const at = Date.parse(timestamp) / 1000;
  return at >= window.from && at < window.to;
}

/**
 * ログに記録された出来事を集計項目に対応させる。
 * @param record - イベントの外側のレコード
 * @param payload - イベントの詳細
 * @returns 集計できる項目。集計対象外や成否不明なら undefined
 */
function eventKind(
  record: RolloutRecord,
  payload: RolloutRecord,
): "prompt" | "interrupt" | ReturnType<typeof responseKind> {
  if (record.type === "response_item") return responseKind(payload);
  if (record.type !== "event_msg") return undefined;
  if (payload.type === "user_message") return "prompt";
  if (payload.type === "turn_aborted") return "interrupt";
  return undefined;
}

/**
 * 窓に紐付いた Codex の記録から定量値を数える。
 * @remarks 隣り合う窓に同じ記録が入らないよう、時刻範囲の上限は含めない。
 * @param transcript - セッションのローカル記録
 * @param window - セッション ID、時刻の範囲、作業ツリーの判定
 * @returns 観測できた集計値
 */
export function countCodexEvents(
  transcript: string,
  window: SessionWindow,
): CodexCounts | undefined {
  const firstNewline = transcript.indexOf("\n");
  if (firstNewline < 0) return undefined;
  if (!matchesSession(parse(transcript.slice(0, firstNewline)), window)) return undefined;

  let inScope = true;
  let humanPrompts = 0;
  let toolCalls = 0;
  let interrupts = 0;
  let sawEvent = false;
  let toolFailures: number | undefined;

  for (const line of transcript.slice(firstNewline + 1).split("\n")) {
    const record = parse(line);
    const payload = object(record?.payload);
    if (record === undefined || payload === undefined) continue;
    if (record.type === "turn_context" && typeof payload.cwd === "string") {
      inScope = window.ownsDirectory(payload.cwd);
    }
    if (!inScope || !isWithinWindow(record.timestamp, window)) continue;

    const kind = eventKind(record, payload);
    switch (kind) {
      case "prompt":
        humanPrompts += 1;
        break;
      case "interrupt":
        interrupts += 1;
        break;
      case "call":
        toolCalls += 1;
        break;
      case "success":
      case "failure":
        toolFailures = (toolFailures ?? 0) + Number(kind === "failure");
        break;
      default:
        continue;
    }
    sawEvent = true;
  }

  if (!sawEvent) return undefined;
  return { humanPrompts, toolCalls, interrupts, toolFailures };
}
