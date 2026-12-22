import path from "node:path";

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
 * 記録のパスが指定した保管先の JSONL か判定する。
 * @param directory - 許可した保管先
 * @param file - 記録への絶対パス
 * @returns 保管先の配下にある JSONL なら true
 */
export function isCodexTranscriptPath(directory: string, file: string): boolean {
  const relative = path.relative(directory, file);
  return (
    path.isAbsolute(file) &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative) &&
    path.extname(relative) === ".jsonl"
  );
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
  const header = parse(transcript.slice(0, firstNewline));
  const meta = object(header?.payload);
  if (
    header?.type !== "session_meta" ||
    meta?.id !== window.id ||
    typeof meta.cwd !== "string" ||
    !window.ownsDirectory(meta.cwd)
  ) {
    return undefined;
  }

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
    if (!inScope || typeof record.timestamp !== "string") continue;
    const at = Date.parse(record.timestamp) / 1000;
    if (!(at >= window.from && at < window.to)) continue;

    if (record.type === "event_msg" && payload.type === "user_message") {
      humanPrompts += 1;
      sawEvent = true;
    } else if (record.type === "event_msg" && payload.type === "turn_aborted") {
      interrupts += 1;
      sawEvent = true;
    } else if (record.type === "response_item") {
      const kind = responseKind(payload);
      if (kind === "call") toolCalls += 1;
      if (kind === "success" || kind === "failure") {
        toolFailures = (toolFailures ?? 0) + Number(kind === "failure");
      }
      if (kind !== undefined) sawEvent = true;
    }
  }

  if (!sawEvent) return undefined;
  return { humanPrompts, toolCalls, interrupts, toolFailures };
}
