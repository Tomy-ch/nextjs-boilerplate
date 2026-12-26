// 読解を求める問いを組み立て、返ってきた本文を節ごとに読み分ける判定。
//
// **読解そのものはここでは行わない。**ここが持つのは「何を尋ねるか」と「返ってきたものを
// どう読み分けるか」だけで、モデルの呼び出しは入口が担う。
//
// 読解を CI ではなく手元で行うのは、[README](../README.md) が挙げる決定が
// 「読むのは記録を作った機械の上だけ」「外へ出るのは読んだ結果であって記録そのものではない」と
// 決めているためである。**逐語を public な場へ出す縮退経路は持たない。**

import { type Candidate, looksSecret } from "./candidates.js";
import type { Observation } from "./observation.js";

/**
 * 読解が埋める節。
 *
 * @remarks
 * 週次はこのうち `改善案` だけを名指しで拾います（[integration.ts](integration.ts)）。
 * 節のうち唯一、**そのまま議題になる形で書かれる節**だからです。
 */
export const BODY_SECTIONS: readonly string[] = [
  "結果",
  "摩擦",
  "AI の読み違い",
  "スキル / 規約の穴",
  "道具の穴",
  "人の介入",
  "改善案",
  "根拠",
];

/** 週次が名指しで拾う節。綴りを変えたときに、拾えなくなる側が黙って空になるのを防ぐ。 */
export const IMPROVEMENT_SECTION = "改善案";

/** ラベルの接頭辞。分類は `feedback/<種別>` の形で issue に付く。 */
export const KIND_LABEL_PREFIX = "feedback/";

/** 所見の種別。ラベルからの変換で許可リストとして使う。 */
export type FindingKind =
  | "skill"
  | "architecture"
  | "documentation"
  | "tooling"
  | "ai-misread"
  | "ci"
  | "developer-experience";

/** 取りうる種別の全体。 */
export const FINDING_KINDS: readonly FindingKind[] = [
  "skill",
  "architecture",
  "documentation",
  "tooling",
  "ai-misread",
  "ci",
  "developer-experience",
];

/** モデルが返した読解。 */
export type Summary = {
  readonly sections: Readonly<Record<string, string>>;
  readonly kinds: readonly FindingKind[];
  /** 出口の関門で落とした節の名前。落としたことは本文に出す */
  readonly dropped: readonly string[];
};

const KINDS_LINE = /^kinds:(.*)$/;

/**
 * 最終行から分類を取り出す。
 *
 * @remarks
 * `kinds:` の接頭辞が無く分類名だけを並べた行も分類として読みます。接頭辞だけを見ると、
 * **その行が本文に残ったまま分類が空になり**、issue が「分類なし」として集計されます。
 * 読むのは**行の全体が既知の分類の並びであるとき**に限ります —— 本文の一部が偶然この形に
 * なることは、既知の名前だけで構成される必要があるためほぼ起きません。
 *
 * @param lastLine - 出力の末尾の非空行
 * @returns 既知の分類の並び。分類の行でなければ null
 */
function kindsOf(lastLine: string): readonly FindingKind[] | null {
  const matched = KINDS_LINE.exec(lastLine);
  const body = matched === null ? lastLine : matched[0].slice("kinds:".length);
  const parts = body
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value !== "");

  if (matched === null && parts.length === 0) {
    return null;
  }

  const known = new Set<string>(FINDING_KINDS);

  if (matched === null && !parts.every((part) => known.has(part))) {
    return null;
  }

  const kinds: FindingKind[] = [];

  for (const part of parts) {
    if (known.has(part) && !kinds.includes(part as FindingKind)) {
      kinds.push(part as FindingKind);
    }
  }

  return kinds;
}

/**
 * 読解を求める問いを組み立てる。
 *
 * @param observation - 窓の打刻と記録から集計した値
 * @param candidates - 選出理由を添えた人の発話の抜粋
 * @returns 観測値と候補、所見の書き方をまとめたプロンプト
 */
export function buildPrompt(observation: Observation, candidates: readonly Candidate[]): string {
  const lines: string[] = [
    "あなたは開発セッションの記録を読み、そこで何が摩擦になったかを言葉にする担当です。",
    "",
    "## 観測（決定的に数えた値）",
    "",
    `窓 ID: ${observation.windowId}`,
  ];

  if (observation.humanPrompts !== undefined) {
    lines.push(`人の発話: ${observation.humanPrompts}`);
  }

  if (observation.toolCalls !== undefined) {
    lines.push(`道具の呼び出し: ${observation.toolCalls}`);
  }

  if (observation.toolFailures !== undefined) {
    lines.push(`道具の失敗: ${observation.toolFailures}`);
  }

  if (observation.interrupts !== undefined) {
    lines.push(`中断: ${observation.interrupts}`);
  }

  const skills = Object.entries(observation.skills ?? {})
    .map(([name, count]) => `${name} ${count}`)
    .join(", ");

  if (skills !== "") {
    lines.push(`スキルの呼び出し: ${skills}`);
  }

  for (const phase of observation.phases) {
    lines.push(`段 ${phase.from} → ${phase.to}: ${phase.sec} 秒`);
  }

  lines.push("", "## 読解候補（機械が選んだ逐語の抜粋）", "");

  if (candidates.length === 0) {
    lines.push("該当したターンはありません。");
  } else {
    for (const candidate of candidates) {
      lines.push(`- \`${candidate.reason}\``, `  > ${candidate.text}`);
    }
  }

  lines.push(
    "",
    "## 出力",
    "",
    "次の見出しをこの順で出力し、各節を日本語で埋めてください。見出し以外の前置きや後書きは書かないこと。",
    "",
    ...BODY_SECTIONS.map((section) => `## ${section}`),
    "",
    "書き方:",
    "- 読み取れないことは書かない。候補に根拠が無い節は「該当なし」とだけ書く。",
    "  埋めるために推測すると、この issue が後で集計されたとき根拠の無い所見が数に入る。",
    "- closedAt は開発の窓の終了を表す。PR のクローズやマージは closedAt から判断しない。",
    "  prOpenedAt は PR の公開、mergedAt はマージを表す。打刻が無ければ、それだけで未実施とは判断しない。",
    "  区間の秒数は打刻間の経過時間であり、その段で実際に作業した時間として扱わない。",
    "  0 秒は秒単位の打刻が同じ値だったことを表す。窓が開く前に作業したとは判断しない。",
    "- 候補は人の発話の抜粋で、直前の AI の返答は含まない。",
    "  「スキルの前後」と「通常の発話」は、経緯を読むための発話であり、それ自体は摩擦の証拠ではない。",
    "  「是正」という選出理由だけで訂正の対象を推測しない。",
    "  AI が何を読み違えたかを根拠から特定できる場合だけ、「AI の読み違い」に記載し、ai-misread に分類する。",
    "  特定できなければ「AI の読み違い」は「該当なし」とし、ai-misread を付けない。",
    "- 根拠には、どの段・どの数・どの打刻に基づくかを書く。PR / issue の番号と、短縮したコミットの SHA は参照してよい。",
    "  **セッションの記録の逐語を引用しないこと。**この issue は公開の場へ出るので、記録そのものは外へ出せない。",
    "  候補の内容は、逐語ではなく自分の言葉で言い直すこと。",
    "- 改善案は、対象（skill / rule / doc / ci / tool）が特定できる場合だけ書く。",
    "",
    "最後の行に、該当する分類をカンマ区切りで 1 行だけ出力してください。該当が無ければ空にすること。",
    `  kinds: ${FINDING_KINDS.join(" / ")} のうち該当するもの`,
  );

  return lines.join("\n");
}

/**
 * `## 見出し` で区切られた本文を、節ごとに読み分ける。
 *
 * @remarks
 * 知らない見出しは捨てます。ここが緩いと、**モデルが見出しを言い換えただけで本文が丸ごと
 * 欠けたことに気づけません**。
 *
 * @param body - モデルの出力本文
 * @returns 既知の見出しごとの本文。空の節は含めない
 */
export function parseSections(body: string): Readonly<Record<string, string>> {
  const known = new Set(BODY_SECTIONS);
  const sections: Record<string, string> = {};
  let current: string | null = null;
  let buffer: string[] = [];

  /** 溜めた行を、いまの節の本文として確定する。 */
  const flush = (): void => {
    if (current !== null) {
      const text = buffer.join("\n").trim();

      if (text !== "") {
        sections[current] = text;
      }
    }

    buffer = [];
  };

  for (const line of body.split("\n")) {
    const heading = /^##(?!#)(.*)$/.exec(line)?.[1]?.trim();

    if (heading) {
      flush();
      current = known.has(heading) ? heading : null;

      continue;
    }

    if (current !== null) {
      buffer.push(line);
    }
  }

  flush();

  return sections;
}

/**
 * モデルの出力を読み分ける。
 *
 * @remarks
 * 分類は最終行にだけ現れる約束なので、**末尾の非空行 1 本しか見ません**。行頭一致で全行を
 * 掃くと、根拠に引用した逐語がたまたま `kinds:` で始まっていた場合にその行が本文から抜かれます。
 *
 * 既知の節が 1 つも取れなければ `undefined` を返し、呼び出し側は**読解が無かったものとして
 * 扱います** —— 空の節を並べると「読んだが何も無かった」と区別が付きません。
 *
 * @param output - モデルの出力
 * @param candidates - 渡した候補。逐語の検査に使う
 * @returns 読み分けた読解。既知の節が 1 つも取れなければ `undefined`
 */
export function parseSummary(
  output: string,
  candidates: readonly Candidate[] = [],
): Summary | undefined {
  const lines = output.split("\n");
  // 添字と本文を別々に取る。要素を取り出してから既定値を当てると、空行しか無い出力でしか
  // 通らない枝が残る —— その出力は実在するので、枝ごと残して塞ぐ。
  const lastIndex = lines.findLastIndex((line) => line.trim() !== "");
  const lastLine = lines.findLast((line) => line.trim() !== "")?.trim() ?? "";
  const found = kindsOf(lastLine);
  const kinds = found ?? [];

  if (found !== null) {
    lines.splice(lastIndex, 1);
  }

  const { sections, dropped } = dropSecretSections(parseSections(lines.join("\n")), candidates);

  return Object.keys(sections).length === 0 && dropped.length === 0
    ? undefined
    : { sections, kinds, dropped };
}

/**
 * 逐語とみなす一致の長さ。
 *
 * @remarks
 * 短すぎると、同じ話題を自分の言葉で言い直した文が当たります。長すぎると、言い回しを少し
 * 変えただけの引用が通ります。40 文字は**引用でなければ偶然一致しない長さ**として置いています。
 */
const QUOTE_RUN_CHARS = 40;

/** 全文の一致を逐語とみなす、短い候補の下限。これより短い相槌は言い直しとも一致する。 */
const SHORT_QUOTE_CHARS = 10;

/** 逐語とみなす、英数字の並びの一致の長さ。短縮した SHA や窓 ID より長い値として置く。 */
const TOKEN_CHARS = 20;

/**
 * 言い直しでは現れない、鍵や ID らしい並びを 20 文字ずつ取り出す。
 *
 * @remarks
 * 英字と数字の両方を求めるのは、読解が書くはずのスキル名や、数字を含まない関数名を対象から外すためです。
 *
 * @param text - 候補の本文
 * @returns 英字と数字の両方を含む 20 文字の並び。長い並びからは、1 文字ずつずらした全部
 */
function tokenRuns(text: string): readonly string[] {
  return (text.match(/[A-Za-z0-9]+/g) ?? [])
    .flatMap((run) =>
      Array.from({ length: run.length - TOKEN_CHARS + 1 }, (_, i) => run.slice(i, i + TOKEN_CHARS)),
    )
    .filter((piece) => /[A-Za-z]/.test(piece) && /\d/.test(piece));
}

/**
 * 空白を潰して比較の土俵を揃える。書式の違いを一致の差にしない。
 *
 * @param text - 潰す文字列
 * @returns 空白を除いた文字列
 */
function flatten(text: string): string {
  return text.replace(/\s+/g, "");
}

/**
 * 節が、渡した候補の逐語を含むか。
 *
 * @remarks
 * **これは宣言ではなく検査です。**候補として渡した本文は分かっているので、それが返ってきた
 * 本文にそのまま現れたかは機械で判定できます。
 *
 * 判定できるのは**渡した候補との一致だけ**です。モデルが候補以外の記憶から書いた逐語は
 * ここでは捕まりません —— 捕まる範囲を広げたければ、渡す材料の側を絞ります。
 *
 * 長い英数字の並びは、**空白を潰す前の本文どうし**で比べます。潰した後では、離れた語がつながって
 * 当たることがあります。
 *
 * @param text - 検査する節の本文
 * @param candidates - 渡した候補
 * @returns 候補の逐語を含めば真
 */
export function containsQuote(text: string, candidates: readonly Candidate[]): boolean {
  const flat = flatten(text);

  return candidates.some((candidate) => {
    if (tokenRuns(candidate.text).some((token) => text.includes(token))) {
      return true;
    }

    const source = flatten(candidate.text);
    const run = Math.min(source.length, QUOTE_RUN_CHARS);

    if (run < SHORT_QUOTE_CHARS) {
      return false;
    }

    for (let i = 0; i + run <= source.length; i += 1) {
      if (flat.includes(source.slice(i, i + run))) {
        return true;
      }
    }

    return false;
  });
}

/**
 * 秘密らしき形を含む節を落とす。
 *
 * @remarks
 * 落とすのは節ごとで、**迷ったら落とします**。1 節欠けても他の節が残りますが、公開した 1 行は
 * 取り消せません。入口（候補の濾過）だけでなく出口もここで濾すのは、モデルが候補以外から
 * 書き起こす余地があるためです。
 *
 * 落とす理由は 2 つ —— 秘密らしき形と、**候補の逐語**です。後者は
 * 「記録そのものを外へ出さない」に当たります（[README](../README.md)）。
 *
 * @param sections - 節ごとの本文
 * @param candidates - 渡した候補
 * @returns 残した節と、落とした節の名前
 */
export function dropSecretSections(
  sections: Readonly<Record<string, string>>,
  candidates: readonly Candidate[] = [],
): {
  readonly sections: Record<string, string>;
  readonly dropped: readonly string[];
} {
  const kept: Record<string, string> = {};
  const dropped: string[] = [];

  for (const [name, text] of Object.entries(sections)) {
    if (looksSecret(text) || containsQuote(text, candidates)) {
      dropped.push(name);
    } else {
      kept[name] = text;
    }
  }

  return { sections: kept, dropped };
}

/**
 * 読解が無い窓を、理由で分ける。
 *
 * @remarks
 * 「読解が無い」には 3 つの理由があり、**同じものとして出すと嘘になります**。人が省いたのなら
 * 次も省かれます。モデルが呼べなかったのなら材料は手元にあり、次に呼べたときに読めます。
 * 材料そのものが無い（記録を取得できないか、渡せる発話が無い）なら、読める見込みがありません。
 *
 * どれも「所見なし」ではありません。
 */
export type ReadingGap = "読解済み" | "読解を省いた" | "モデルを呼べなかった" | "材料が無かった";

/**
 * 読解の状態を決める。
 *
 * @param summary - 読み分けた読解。無ければ `undefined`
 * @param hasMaterial - モデルへ渡せる発話があったか
 * @param skipped - 人が読解を省いたか
 * @returns 読解の状態
 */
export function readingGap(
  summary: Summary | undefined,
  hasMaterial: boolean,
  skipped = false,
): ReadingGap {
  if (summary !== undefined) {
    return "読解済み";
  }

  if (skipped) {
    return "読解を省いた";
  }

  return hasMaterial ? "モデルを呼べなかった" : "材料が無かった";
}

/**
 * 分類を issue のラベル名にする。
 *
 * @param kinds - 分類
 * @returns `feedback/<種別>` のラベル名
 */
export function kindLabels(kinds: readonly FindingKind[]): readonly string[] {
  return kinds.map((kind) => `${KIND_LABEL_PREFIX}${kind}`);
}

/**
 * issue に付けるラベル。
 *
 * @remarks
 * 分類のラベルは**読解できた窓にだけ**付きます。読めなかった窓に既定の分類を与えると、
 * 週次のクラスタが読んでいない窓で膨らみます —— そちらは `unclassified` として数えられる
 * のが正しい姿です。
 *
 * @param summary - 読み分けた読解。無ければ `undefined`
 * @returns 付けるラベル名
 */
export function issueLabels(summary: Summary | undefined): readonly string[] {
  return summary === undefined ? ["feedback"] : ["feedback", ...kindLabels(summary.kinds)];
}
