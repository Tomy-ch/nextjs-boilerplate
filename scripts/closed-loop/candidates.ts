// モデルに読ませる価値のあるターンを、決定的に選ぶ判定。
//
// **意味の分類はモデルがするが、何を読ませるかはモデルに選ばせない**。
// 窓 1 件でも人の発話は数十件あり、
// 全部を渡せば費用が見合わない。ここで絞ってから渡すのは節約のためだけではなく、**絞りが決定的なら
// 「なぜこのターンが選ばれたか」を後から説明できる**からでもある。
//
// 先に選ぶのは 3 種類 —— 人が是正した発話、中断の直前、道具が失敗した直後。いずれも
// 「うまくいかなかった瞬間」の代理指標であって摩擦そのものではないので、**見落としもする**。
// 取りこぼしを許してでも読む量を抑える、という判断である。
//
// それだけでは作業の進み方とスキルの使われ方が分からないので、残りの枠は通常の発話で埋める。

import type { Event } from "./events.js";

/** なぜこのターンが選ばれたか。モデルへ渡すときに添える。 */
type CandidateReason = "是正" | "中断の直前" | "失敗の直後" | "スキルの前後" | "通常の発話";

/** モデルに読ませる 1 件。 */
export type Candidate = {
  readonly at: number;
  readonly reason: CandidateReason;
  readonly text: string;
};

/**
 * 人が是正したことを示す語。
 *
 * @remarks
 * 丁寧な訂正、質問の形をした指摘、黙って直した場合は捕まりません。ここは網羅ではなく
 * **読む価値が高い順に絞る**ための足切りで、**語を増やすほど絞りが緩みます**。
 */
const CORRECTIVE_MARKERS: readonly string[] = [
  "違う",
  "ではなく",
  "じゃなく",
  "勘違い",
  "間違",
  "戻して",
  "そうじゃ",
  "誤読",
  "なんで",
  "要らな",
  "不要",
];

/**
 * 秘密らしき形。
 *
 * @remarks
 * 候補はモデルへ渡され、読解の結果は public な issue へ出ます。**疑わしきは落とす**を崩さない
 * こと —— 落とした 1 件は他の候補で埋まりますが、**出てしまった 1 件は取り消せません**。
 */
const SECRET_PATTERNS: readonly RegExp[] = [
  /gh[pousr]_[A-Za-z0-9]{16,}/,
  /github_pat_\w{20,}/,
  /(?:\b|\\[nrt]|%[0-9A-Fa-f]{2})(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}/,
  /AKIA[0-9A-Z]{16}/,
  /ASIA[0-9A-Z]{16}/,
  /xox[abposr]-[A-Za-z0-9-]{10,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /:\/\/(?!\[(?:[0-9A-Fa-f.]*:){2,}[0-9A-Fa-f.]*\])[^\s:/]*:[^\s/]+@/,
  // 単語境界を前に置かないのは、環境変数名の形をした鍵を取り逃さないため —— `\btoken\b` は
  // `SONAR_TOKEN=` に当たらない。
  /(?:token|secret|credential|password|passwd|api[_-]?key)\s*[:=]\s*["']?[\w\-.+/]{12,}/i,
  // `pass` / `pwd` は語として短く、`passing` や `cwd` に当たる。前後を区切って
  // `DB_PASS=` や `pwd:` の形だけを拾う。
  /(?:^|[\s_\-.])(?:pass|pwd)\s*[:=]\s*["']?[\w\-.+/]{8,}/i,
  // `curl -u user:secret` の形。URL の userinfo とは別の経路で、こちらは `://` を持たない。
  /\s-u\s+[^\s:@/]+:[^\s]{6,}/,
  /\bBearer\s+[\w\-.=]{20,}/i,
  // ここから下は、鍵名が無くても接頭辞で分かる鍵。前を区切らないのは、ログの `\n` や URL の `%3D` の
  // 直後に続く鍵を取り逃さないため。
  /(?:sk|pk|rk)_(?:org_)?(?:test|live|prod)_[A-Za-z0-9]{10,}/,
  /whsec_[A-Za-z0-9+/=_-]{16,}/,
  /AIza[\w-]{35}/,
  /npm_[A-Za-z0-9]{36}/,
  /gl(?:pat|oas|dt|rt|rtr|cbt|jsrt|ptt|ft|imt|agent|wt|soat|ffct|hcat)-[\w.-]{20,}/,
];

/** Markdown で記号の前に置くエスケープ。表示すると外れるので、鍵の形は外した後でも見る。 */
const MARKDOWN_ESCAPE = /\\([!-/:-@[-`{-~])/g;

/** 接頭辞の分からない鍵とみなす、英数字の並び。32 文字は、本文に現れるふつうの名前より長い値として置く。 */
const LONG_RUN = /[A-Za-z0-9]{32,}/g;

/**
 * 小文字・大文字・数字がそろった長い英数字の並びを含むか。
 *
 * @remarks
 * 3 種類をすべて求めるのは、コミットの SHA やハッシュ値（小文字の 16 進）を落とさないためです。
 *
 * @param text - 判定する本文
 * @returns 該当する並びを 1 つでも含めば true
 */
function hasMixedRun(text: string): boolean {
  return (text.match(LONG_RUN) ?? []).some(
    (run) => /[a-z]/.test(run) && /[A-Z]/.test(run) && /\d/.test(run),
  );
}

/** JWT の区間とみなす、最も短い文字数。 */
const JWT_PART_CHARS = 10;

/** JWT の先頭の区間。`eyJ` は、JSON の `{"` を base64url にした形。 */
const JWT_HEAD = /eyJ[\w-]{10}/;

/**
 * JWT の形をした、点でつないだ 3 つの区間を含むか。
 *
 * @param text - 判定する本文
 * @returns 該当する並びを 1 つでも含めば true
 */
function hasJwt(text: string): boolean {
  return text.split(/[^\w.-]/).some((run) => {
    const parts = run.split(".");

    return parts.some(
      (part, index) =>
        JWT_HEAD.test(part) &&
        parts.slice(index + 1, index + 3).filter(({ length }) => length >= JWT_PART_CHARS)
          .length === 2,
    );
  });
}

/** 既定の上限。1 窓ぶんとして読ませても費用が見合う量。 */
const DEFAULT_LIMIT = 40;

/** 1 件あたりの本文の長さ。 */
const DEFAULT_EXCERPT_CHARS = 600;

/**
 * 秘密らしき形を含むか。
 *
 * @param text - 判定する本文
 * @returns 秘密らしき形を 1 つでも含めば true
 */
export function looksSecret(text: string): boolean {
  return [text, text.replace(MARKDOWN_ESCAPE, "$1")].some(
    (form) =>
      SECRET_PATTERNS.some((pattern) => pattern.test(form)) || hasJwt(form) || hasMixedRun(form),
  );
}

/**
 * 本文が是正の合図を含むか。
 *
 * @param text - 人の発話の本文
 * @returns 是正の語を含めば true
 */
export function isCorrective(text: string): boolean {
  return CORRECTIVE_MARKERS.some((marker) => text.includes(marker));
}

/**
 * 本文を要約せずに切り詰める。
 *
 * @remarks
 * 切るのは長さだけで、意味には触れません。**要約はモデルの仕事**であり、ここで先に要約すると
 * 「決定的に選んだ」と言えなくなります。
 *
 * @param text - 切り詰める本文
 * @param maxChars - 残す最大の文字数
 * @returns 空白を 1 つに畳み、上限を超えた分を `…` で切った本文
 */
export function excerpt(text: string, maxChars: number): string {
  const flat = text.replace(/\s+/g, " ").trim();

  return flat.length <= maxChars ? flat : `${flat.slice(0, maxChars)}…`;
}

type Said = { readonly at: number; readonly text: string };

/**
 * モデルへ渡してよい人の発話を取り出す。
 *
 * @param ordered - 時刻順の出来事
 * @returns 本文があり、秘密らしき形を含まない発話
 */
function readablePrompts(ordered: readonly Event[]): readonly Said[] {
  return ordered.flatMap((event) =>
    event.kind === "prompt" &&
    event.text !== undefined &&
    event.text !== "" &&
    // 秘密らしき本文は、どの理由に当たっても候補にしない。
    !looksSecret(event.text)
      ? [{ at: event.at, text: event.text }]
      : [],
  );
}

/**
 * 読ませる候補を選ぶ。
 *
 * @param events - 窓に属する出来事。時刻順である必要はない
 * @param limit - 上限。多い場合は 是正 → 中断の直前 → 失敗の直後 の順に残す
 * @param maxChars - 1 件あたりの本文の長さ
 * @returns 是正 → 中断の直前 → 失敗の直後 の順に並べた候補
 *
 * @remarks
 * 優先順位は**「人が明示的に是正した」を最上位**に置きます。中断と失敗は機械が観測した兆候に
 * すぎませんが、**是正は人がそう言った事実**だからです。
 */
export function selectCandidates(
  events: readonly Event[],
  limit: number = DEFAULT_LIMIT,
  maxChars: number = DEFAULT_EXCERPT_CHARS,
): readonly Candidate[] {
  const ordered = [...events].sort((a, b) => a.at - b.at);
  const prompts = readablePrompts(ordered);

  const corrective: Candidate[] = [];
  const beforeInterrupt: Candidate[] = [];
  const afterFailure: Candidate[] = [];
  const taken = new Set<number>();

  /** まだ取っていない発話を、理由を添えて候補の列へ積む。 */
  const push = (into: Candidate[], said: Said, reason: CandidateReason): void => {
    if (taken.has(said.at)) {
      return;
    }

    taken.add(said.at);
    into.push({ at: said.at, reason, text: excerpt(said.text, maxChars) });
  };

  for (const prompt of prompts) {
    if (isCorrective(prompt.text)) {
      push(corrective, prompt, "是正");
    }
  }

  // 中断の直前の発話。何を止めたのかは、その手前で人が言ったことに書いてある。
  for (const event of ordered) {
    if (event.kind !== "interrupt") {
      continue;
    }

    const prior = [...prompts].reverse().find((prompt) => prompt.at <= event.at);

    if (prior !== undefined) {
      push(beforeInterrupt, prior, "中断の直前");
    }
  }

  // 失敗の直後の発話。人がそこで何と言ったかに、失敗の意味が現れる。
  for (const event of ordered) {
    if (event.kind !== "tool_result" || event.ok !== false) {
      continue;
    }

    const next = prompts.find((prompt) => prompt.at >= event.at);

    if (next !== undefined) {
      push(afterFailure, next, "失敗の直後");
    }
  }

  return [...corrective, ...beforeInterrupt, ...afterFailure].slice(0, Math.max(limit, 0));
}

/**
 * 経緯とスキルの使われ方を読むための発話を並べる。
 *
 * @param events - 窓に属する出来事
 * @returns スキル呼び出しの前後、それ以外の順に並べた候補
 */
function toContext(events: readonly Event[]): readonly Candidate[] {
  const ordered = [...events].sort((a, b) => a.at - b.at);
  const prompts = readablePrompts(ordered);
  const aroundSkill = new Set<Said>();

  for (const event of ordered) {
    if (event.kind !== "command") {
      continue;
    }

    const before = prompts.findLast((prompt) => prompt.at <= event.at);
    const after = prompts.find((prompt) => prompt.at > event.at);

    for (const said of [before, after]) {
      if (said !== undefined) {
        aroundSkill.add(said);
      }
    }
  }

  return [...aroundSkill, ...prompts.filter((prompt) => !aroundSkill.has(prompt))].map((said) => ({
    at: said.at,
    reason: aroundSkill.has(said) ? "スキルの前後" : "通常の発話",
    text: excerpt(said.text, DEFAULT_EXCERPT_CHARS),
  }));
}

/**
 * 1 窓ぶんの読解の材料を選ぶ。
 *
 * @param events - 窓に属する出来事
 * @returns 時刻順の候補。上限を超える場合は、摩擦の兆候・スキルの前後・通常の発話の順に残す
 */
export function selectMaterial(events: readonly Event[]): readonly Candidate[] {
  const friction = selectCandidates(events);
  const context = toContext(events).filter(
    (said) => !friction.some((found) => found.at === said.at && found.text === said.text),
  );

  return [...friction, ...context].slice(0, DEFAULT_LIMIT).sort((a, b) => a.at - b.at);
}
