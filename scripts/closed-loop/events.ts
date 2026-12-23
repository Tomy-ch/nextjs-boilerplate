// セッションの記録の 1 行から、出来事を取り出す判定。ファイルの読み取りは入口が持ち、
// ここは受け取った行だけから答えを出す。
//
// 数え上げ([transcript.ts](transcript.ts))も、読ませる候補の選定([candidates.ts](candidates.ts))も、
// ここが出した出来事の列を読む。**記録の形を知っているのはこのモジュールだけ**にするためで、
// 形が変わったときに直す場所を 1 つにする。
//
// なぜ記録を読むのか、どこまでを読んでよいのかは
// [README](../README.md) が挙げる決定が持つ。

type EventKind = "prompt" | "assistant" | "tool_use" | "tool_result" | "interrupt" | "command";

/** 記録から取り出した出来事 1 つ。 */
export type Event = {
  /** 起きた時刻（epoch 秒）。記録に時刻が無ければ 0 */
  readonly at: number;
  readonly kind: EventKind;
  /** `prompt` の本文 */
  readonly text?: string;
  /** `tool_use` の道具名、`command` のスキル名 */
  readonly name?: string;
  /** `tool_result` が成功したか */
  readonly ok?: boolean;
};

/**
 * 記録の形のうち、この判定が読む部分だけ。
 *
 * @remarks
 * 全体を型にしません —— 形を決めているのはツールで、版が上がれば知らない鍵が増えます。
 * **読む鍵だけを宣言する**ことで、増えた鍵はここを素通りします。
 */
type Line = {
  readonly sessionId?: unknown;
  readonly cwd?: unknown;
  readonly type?: unknown;
  readonly timestamp?: unknown;
  readonly message?: unknown;
  readonly isMeta?: unknown;
  readonly isCompactSummary?: unknown;
  readonly origin?: unknown;
  readonly promptSource?: unknown;
};
type Origin = { readonly kind?: unknown };
type Message = { readonly content?: unknown };
type SkillInput = { readonly skill?: unknown };
type Block = {
  readonly type?: unknown;
  readonly name?: unknown;
  readonly input?: unknown;
  readonly is_error?: unknown;
  readonly text?: unknown;
};

/**
 * `/<名前>` を打ったときに記録へ入る綴り。
 *
 * @remarks
 * 起動は 2 つの形で現れます —— `Skill` 道具の呼び出しと、この綴りです。**両方を出す**。
 * 片方だけにすると、打ち方の違いが起動回数の違いに化けます。
 */
const COMMAND_TAG_OPEN = "<command-name>";
const COMMAND_TAG_CLOSE = "</command-name>";
const COMMAND_NAME_RE = /<command-name>\/?[a-z0-9-]+<\/command-name>/g;

/** 人が実行を中断したときに記録へ入る綴り。 */
const INTERRUPTION_MARK = "[Request interrupted";

/** 人が入力したことを示す `promptSource` の値。 */
const HUMAN_PROMPT_SOURCES: ReadonlySet<string> = new Set([
  "typed",
  "suggestion_accepted",
  "queued",
]);

/**
 * `isMeta` を持たずに差し込まれる本文の目印。
 *
 * @remarks
 * 出所の鍵を持たない行のうち `isMeta` の付いたもの（スキル本文、別セッションからの通知）は構造で
 * 落ちるので、ここへは載せません。文脈圧縮の要約は `isCompactSummary` でも落ちますが、目印にも
 * 残します。要約が人の発話に混ざると、私的な要約が公開される読解の材料へ流れるためです。
 */
const INJECTED_MARKERS: readonly string[] = [
  "<task-notification>",
  "<local-command-caveat>",
  "<command-name>",
  "<system-reminder>",
  "This session is being continued from a previous conversation",
];

/**
 * ISO の時刻を epoch 秒にする。
 *
 * @param value - 記録の `timestamp`
 * @returns epoch 秒。文字列でないか読めなければ 0
 */
function toEpoch(value: unknown): number {
  if (typeof value !== "string") {
    return 0;
  }

  const ms = Date.parse(value);

  return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
}

/**
 * 発話の中身 1 つ分から出来事を取り出す。
 *
 * @param part - 発話の中身のブロック
 * @param at - その行の時刻（epoch 秒）
 * @returns 道具の呼び出し・結果・起動の出来事
 */
function fromBlock(part: Block, at: number): readonly Event[] {
  const found: Event[] = [];

  if (part.type === "tool_use" && typeof part.name === "string") {
    found.push({ at, kind: "tool_use", name: part.name });

    if (part.name === "Skill") {
      const input = part.input;
      const skill =
        typeof input === "object" && input !== null ? (input as SkillInput).skill : undefined;

      if (typeof skill === "string") {
        found.push({ at, kind: "command", name: skill });
      }
    }
  }

  if (part.type === "tool_result") {
    found.push({ at, kind: "tool_result", ok: part.is_error !== true });
  }

  if (typeof part.text === "string") {
    found.push(...fromText(part.text, at));
  }

  return found;
}

/**
 * 本文から `/<名前>` の起動を取り出す。
 *
 * @param text - 本文
 * @param at - その行の時刻（epoch 秒）
 * @returns 綴りの数だけの `command` の出来事
 */
function fromText(text: string, at: number): readonly Event[] {
  const found: Event[] = [];

  for (const [tag] of text.matchAll(COMMAND_NAME_RE)) {
    const name = tag.slice(COMMAND_TAG_OPEN.length, -COMMAND_TAG_CLOSE.length).replace(/^\//, "");

    found.push({ at, kind: "command", name });
  }

  return found;
}

/**
 * user の行から、人の発話と中断を取り出す。
 *
 * @param record - 記録の 1 行
 * @param at - その行の時刻（epoch 秒）
 * @returns `prompt` と `interrupt` の出来事
 */
function fromUserLine(record: Line, at: number): readonly Event[] {
  const text = textOf(record);
  const found: Event[] = [];

  if (isHumanPrompt(record, text)) {
    found.push({ at, kind: "prompt", text });
  }

  if (isHumanOrigin(record) && text.includes(INTERRUPTION_MARK)) {
    found.push({ at, kind: "interrupt" });
  }

  return found;
}

type TranscriptScope = {
  readonly sessionId: string;
  ownsDirectory(cwd: string): boolean;
};

/**
 * 記録の 1 行から出来事を取り出す。
 *
 * @remarks
 * 解釈できない行は**空を返します**。記録の形はツールが決めており、版が上がれば知らない形が
 * 現れます。そこで落ちると、**新しい形が 1 行混ざっただけで窓ごと読めなくなります**。
 * 落とした量は `countUnparsable` が別に数えるので、黙って消えるわけではありません。
 *
 * @param line - 記録の 1 行
 * @param scope - 窓を読むときに照合するセッションと作業ツリー
 * @returns 取り出した出来事。解釈できなければ空
 */
export function parseLine(line: string, scope?: TranscriptScope): readonly Event[] {
  if (line.trim() === "") {
    return [];
  }

  let entry: unknown;

  try {
    entry = JSON.parse(line);
  } catch {
    return [];
  }

  if (typeof entry !== "object" || entry === null) {
    return [];
  }

  const record = entry as Line;
  if (
    scope !== undefined &&
    (record.sessionId !== scope.sessionId ||
      typeof record.cwd !== "string" ||
      !scope.ownsDirectory(record.cwd))
  ) {
    return [];
  }
  const at = toEpoch(record.timestamp);
  const found: Event[] = [];

  if (record.type === "user") {
    found.push(...fromUserLine(record, at));
  }

  if (record.type === "assistant") {
    found.push({ at, kind: "assistant" });
  }

  const message = record.message;
  const content =
    typeof message === "object" && message !== null ? (message as Message).content : undefined;

  if (typeof content === "string") {
    found.push(...fromText(content, at));

    return found;
  }

  if (!Array.isArray(content)) {
    return found;
  }

  for (const block of content) {
    if (typeof block !== "object" || block === null) {
      continue;
    }

    found.push(...fromBlock(block as Block, at));
  }

  return found;
}

/**
 * 記録の 1 行の出所が人か。
 *
 * @param record - 記録の 1 行
 * @returns 出所が人なら true
 *
 * @remarks
 * 文脈圧縮の要約は出所の鍵より先に外し、鍵の値に頼らず構造で閉じます。それ以外で出所を正で示す鍵
 * （`origin.kind` / `promptSource`）を持つ行はそれだけで決め、知らない値は人としません。鍵は
 * 新しい版の行にしか無いので、持たない行だけ `isMeta` の除外で決めます。
 */
function isHumanOrigin(record: Line): boolean {
  if (record.isCompactSummary === true) {
    return false;
  }

  const kind =
    typeof record.origin === "object" && record.origin !== null
      ? (record.origin as Origin).kind
      : undefined;

  if (typeof kind === "string") {
    return kind === "human";
  }

  if (typeof record.promptSource === "string") {
    return HUMAN_PROMPT_SOURCES.has(record.promptSource);
  }

  return record.isMeta !== true;
}

/**
 * 記録の 1 行が人の打った発話か。
 *
 * @param record - 記録の 1 行
 * @param text - その行の本文
 * @returns 人の発話なら true
 *
 * @remarks
 * 出所が人でも、道具の結果だけの行・中断の綴り・`/<名前>` の起動は発話に数えません。
 */
function isHumanPrompt(record: Line, text: string): boolean {
  return (
    isHumanOrigin(record) &&
    text !== "" &&
    !text.includes(INTERRUPTION_MARK) &&
    !INJECTED_MARKERS.some((marker) => text.includes(marker))
  );
}

/**
 * 人の発話の本文。文字列でも、text ブロックの連なりでも拾う。
 *
 * @param record - 記録の 1 行
 * @returns 本文。無ければ空文字
 */
function textOf(record: Line): string {
  const message = record.message;
  const content =
    typeof message === "object" && message !== null ? (message as Message).content : undefined;

  if (typeof content === "string") {
    return content;
  }

  if (!Array.isArray(content)) {
    return "";
  }

  return content
    .flatMap((block) =>
      typeof block === "object" && block !== null && typeof (block as Block).text === "string"
        ? [(block as Block).text as string]
        : [],
    )
    .join("\n");
}

/**
 * 記録の全行から出来事を取り出す。
 *
 * @param lines - 記録の行
 * @param scope - 窓を読むときに照合するセッションと作業ツリー
 * @returns 条件を満たす行の出来事を記録順に連ねたもの
 */
export function parseTranscript(
  lines: readonly string[],
  scope?: TranscriptScope,
): readonly Event[] {
  return lines.flatMap((line) => parseLine(line, scope));
}

/**
 * 解釈できなかった行の数。飛ばした行を黙って落とさないために数える。
 *
 * @remarks
 * 記録の形が変わったのか、書き込みの途中だったのかはここでは決まりませんが、数えられなかった
 * 量は報告に出す必要があります。
 *
 * @param lines - 記録の行
 * @returns 空行を除き、JSON として読めなかった行の数
 */
export function countUnparsable(lines: readonly string[]): number {
  return lines.filter((line) => {
    if (line.trim() === "") {
      return false;
    }

    try {
      JSON.parse(line);

      return false;
    } catch {
      return true;
    }
  }).length;
}

/**
 * 窓の時間帯に入る出来事だけを取り出す。
 *
 * @remarks
 * **時刻を持たない出来事は入れません。**どの窓のものか決められないものを既定でどこかへ
 * 入れると、その窓の数だけが理由なく増えます。
 *
 * 閉じていない窓は終端を持たないので、開いた後のすべてが入ります。集計の対象は閉じた窓
 * だけなので、この形が問題になるのは診断のときだけです。
 *
 * @param events - 出来事の列
 * @param openedAt - 窓を開いた時刻（epoch 秒）
 * @param closedAt - 窓を閉じた時刻（epoch 秒）。閉じていなければ null
 * @returns 窓の時間帯に入る出来事
 */
export function withinWindow(
  events: readonly Event[],
  openedAt: number,
  closedAt: number | null,
): readonly Event[] {
  return events.filter(
    (event) => event.at > 0 && event.at >= openedAt && (closedAt === null || event.at <= closedAt),
  );
}
