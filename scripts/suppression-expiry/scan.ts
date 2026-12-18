// 抑止の宣言を、それを置いてよい面から読み取る。判定は rules.ts、ここは読み取りだけを担う。
//
// **面は 2 種類に分かれる。** 撤回条件をデータとして持つ面はその形式のパーサで宣言単位に読み、
// コメントとして持つ面は日付を含む行だけを取り出す（`COMMENT_BORNE_PATHS`）。
//
// 窓の免除（pnpm の `minimumReleaseAgeExclude` / `trustPolicyExclude` と mise.toml の pin）は両者の中間にある ——
// 宣言そのものはデータだが、理由と撤回条件は隣のコメントが持つ。宣言の位置を生の行で突き止めて
// 直上のコメント塊を添えることで、宣言単位に読む。
//
// TOML / YAML / JSON の面はパーサで読み、位置を数えない。TOML のヘッダは角括弧の内側に空白を
// 書けるし、値の中の `"` はエスケープできる。位置を数える実装はそのどちらも読み落とし、エラーを出さずに
// 0 件を返す。

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { parse as parseToml } from "smol-toml";
import { parse as parseYaml } from "yaml";

import { MISE_FILE, type MisePin, pinId, readPins } from "../lib/mise-pins.js";
import type { Suppression } from "./rules.js";

/** リポジトリの根。この層だけが実ファイルの位置を知る。 */
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/** 依存の脆弱性の抑止（osv-scanner）。 */
const OSV_PATH = "osv-scanner.toml";
/** 依存の脆弱性の抑止（trivy）。 */
const TRIVY_PATH = ".trivyignore.yaml";
/** bearer の抑止の置き場。 */
const BEARER_PATH = "bearer.ignore";
/** 動的スキャンの所見の抑止。 */
const ZAP_PATH = ".github/zap/rules.tsv";
/** 依存の冷却期間と trust policy の免除（pnpm）。 */
const PNPM_PATH = "pnpm-workspace.yaml";

/**
 * 撤回条件をコメントとして持つ面。
 *
 * @remarks
 * 抑止の様式が「理由をその場のコメントに書く」ものです。**宣言単位では読めません** —— コメントは
 * 構文木に残らないので、パーサを通した時点で理由が消えます。したがってこれらの面から一覧に載るのは
 * 日付を含む行だけで（対象名は `L<行>`）、日付を持たない条件（「上流が N 以上を要求したら」など）は
 * 見えません。見えないこと自体は報告（`report.ts`）が書き出します。
 *
 * `pnpm-workspace.yaml` がここに居るのは `overrides` のためです。窓の免除は宣言単位で読み、
 * その行はこちらの読み取りから外します。
 */
const COMMENT_BORNE_PATHS = [
  ".gitleaks.toml",
  ".gitleaksignore",
  ".github/zizmor.yml",
  PNPM_PATH,
  "sonar-project.properties",
] as const;

/** 宣言単位では読めない面。報告がこれを名指しする。 */
export const COMMENT_BORNE_SOURCES: readonly string[] = COMMENT_BORNE_PATHS;

/** 日付の並び。行がこれを含むときだけ、コメントを宣言として拾う。 */
const DATE_IN_LINE = /\d{4}-\d{2}-\d{2}/;

/**
 * 面の本文を読む。
 *
 * @param root - リポジトリの根
 * @param relativePath - 根からの相対パス
 * @returns 本文。ファイルが無ければ空文字列
 */
function read(root: string, relativePath: string): string {
  const absolute = path.join(root, relativePath);

  return fs.existsSync(absolute) ? fs.readFileSync(absolute, "utf8") : "";
}

/**
 * 形式として読めなかった面を、空として扱う。
 *
 * @remarks
 * **落とさずに空を返します。** 1 つの面が壊れているせいで週次の点検そのものが止まると、他の面の
 * 期限まで見られなくなります。壊れていること自体は、その形式を所有するツール（osv-scanner /
 * trivy / bearer / pnpm / mise）が自分のゲートで報告します。
 *
 * @typeParam T - 読めたときの形
 * @param text - 面の本文
 * @param parse - その形式のパーサ
 * @returns 読めた値。空か読めなければ undefined
 */
function parsed<T>(text: string, parse: (source: string) => unknown): T | undefined {
  if (text === "") {
    return undefined;
  }

  try {
    return parse(text) as T;
  } catch {
    return undefined;
  }
}

/** 期限の先頭の暦日（`YYYY-M-D`）と、それに続く残り。 */
const CALENDAR_DAY = /^(\d{4})-(\d{1,2})-(\d{1,2})(.*)$/;

/** 暦日に続く時刻。秒と小数秒は省ける。 */
const TIME_OF_DAY = /^[Tt ]\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?/;

/** 時刻に続くオフセット。省ける。 */
const UTC_OFFSET = /^\s*(?:[Zz]|[+-]\d{1,2}(?::?\d{2})?)?$/;

/**
 * 暦日に続く残りが、時刻とオフセットとして読めるか。
 *
 * @param rest - 暦日の後ろに書かれていた文字列
 * @returns 何も続かないか、時刻（とオフセット）だけが続くなら `true`
 */
function isTimeOfDay(rest: string): boolean {
  if (rest === "") {
    return true;
  }

  const time = TIME_OF_DAY.exec(rest);

  return time !== null && UTC_OFFSET.test(rest.slice(time[0].length));
}

/**
 * 期限の項目を、書かれた暦日（`YYYY-MM-DD`）にする。
 *
 * @remarks
 * TOML の日付は `Date` で、YAML の日付は文字列で届きます。どちらも書かれた暦日を取り、月日を
 * 2 桁に揃えます —— `smol-toml` の `Date` は書かれたオフセットのまま `toISOString` を返すので、
 * 時刻とオフセットを付けて書かれても暦日はずれません。
 *
 * 形を見るのは文字列で届く値（YAML の面）だけです。暦日を `YYYY-MM-DD` で書くのは抑止の撤回条件と
 * 同じ様式で、全体が暦日か日時でなければ読めない期限として様式の欠けに回します（`withUntil`）。
 * スキャナが受け付ける形より狭くても、黙って期限の無い宣言にはなりません。
 *
 * @param value - 期限の項目に書かれていた値
 * @returns 暦日。日付として読めなければ `undefined`
 */
function writtenDay(value: unknown): string | undefined {
  const text = value instanceof Date ? value.toISOString() : value;
  const [, year, month, day, rest] =
    typeof text === "string" ? (CALENDAR_DAY.exec(text) ?? []) : [];

  return year === undefined ||
    month === undefined ||
    day === undefined ||
    rest === undefined ||
    !isTimeOfDay(rest)
    ? undefined
    : `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

/**
 * 理由と期限から宣言を組む。
 *
 * @remarks
 * 期限は読めたときだけ `until` に持たせます。書かれているのに読めない期限は、書かれた値のまま
 * `unreadableUntil` に残します —— 落とすと、スキャナが期限を強制しているのに週次の突き合わせだけが
 * 期限の無い宣言として扱います。
 *
 * @param source - 宣言が置かれている面
 * @param subject - 抑止している対象
 * @param condition - 撤回条件の散文
 * @param until - 期限の項目に書かれていた値
 * @returns 宣言 1 件
 */
function withUntil(
  source: string,
  subject: string,
  condition: string,
  until: unknown,
): Suppression {
  if (until === undefined) {
    return { source, subject, condition };
  }

  const day = writtenDay(until);

  return day === undefined
    ? {
        source,
        subject,
        condition,
        unreadableUntil: typeof until === "string" ? until : JSON.stringify(until),
      }
    : { source, subject, condition, until: day };
}

/**
 * 脆弱性 ID ごとの抑止（osv-scanner）。理由は `reason`、期限は `ignoreUntil`。
 *
 * @param root - リポジトリの根
 * @returns 宣言の全件
 */
function osvSuppressions(root: string): readonly Suppression[] {
  const document = parsed<{
    IgnoredVulns?: { id?: string; reason?: string; ignoreUntil?: unknown }[];
  }>(read(root, OSV_PATH), parseToml);

  return (document?.IgnoredVulns ?? []).map((entry) =>
    withUntil(OSV_PATH, entry.id ?? "(id なし)", entry.reason ?? "", entry.ignoreUntil),
  );
}

/**
 * 脆弱性 ID ごとの抑止（trivy）。理由は `statement`、期限は `expired_at`。
 *
 * @param root - リポジトリの根
 * @returns 宣言の全件
 */
function trivySuppressions(root: string): readonly Suppression[] {
  const document = parsed<{
    vulnerabilities?: { id?: string; statement?: string; expired_at?: unknown }[];
  }>(read(root, TRIVY_PATH), parseYaml);

  return (document?.vulnerabilities ?? []).map((entry) =>
    withUntil(TRIVY_PATH, entry.id ?? "(id なし)", entry.statement ?? "", entry.expired_at),
  );
}

/**
 * 検出 1 件ごとの抑止（bearer）。理由は `comment`。
 *
 * @param root - リポジトリの根
 * @returns 宣言の全件
 */
function bearerSuppressions(root: string): readonly Suppression[] {
  const document = parsed<Record<string, { comment?: string }>>(
    read(root, BEARER_PATH),
    JSON.parse,
  );

  return Object.entries(document ?? {}).map(([fingerprint, entry]) => ({
    source: BEARER_PATH,
    subject: fingerprint,
    condition: entry.comment ?? "",
  }));
}

/**
 * 規則ごとの抑止（ZAP）。理由は 3 列目。
 *
 * @remarks
 * **解説かどうかは前後の空白を落として決め、列は生の行から切ります。** 判定を生の行へ当てると
 * 行頭に空白のある解説が規則番号として混ざり、逆に行ごと落としてから切ると、先頭の空列が
 * 潰れて 2 列目が規則番号に繰り上がります。
 *
 * @param root - リポジトリの根
 * @returns 宣言の全件
 */
function zapSuppressions(root: string): readonly Suppression[] {
  return read(root, ZAP_PATH)
    .split(/\r?\n/)
    .filter((line) => {
      const decided = line.trim();

      return decided !== "" && !decided.startsWith("#");
    })
    .flatMap((line) => {
      const [subject, , condition] = line.split("\t");

      return subject === undefined || subject === ""
        ? []
        : [{ source: ZAP_PATH, subject, condition: condition ?? "" }];
    });
}

/**
 * YAML の並びの 1 項目の行。引用の有無を問わず、行末コメントがあればそれも取る。
 *
 * @param entry - 項目の文字列
 * @returns 項目の行に当たる正規表現。1 つ目の捕捉が行末コメント
 */
function listItemLine(entry: string): RegExp {
  const literal = entry.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

  return new RegExp(String.raw`^\s*-\s*(?:"${literal}"|'${literal}'|${literal})\s*(?:#\s*(.*))?$`);
}

/**
 * 直上に続くコメント塊。
 *
 * @param lines - ファイルの生の行
 * @param index - 宣言の行の位置（0 始まり）
 * @returns コメント塊の行番号（1 始まり）と、`#` を落として繋いだ本文
 */
function commentBlockAbove(
  lines: readonly string[],
  index: number,
): { readonly numbers: number[]; readonly text: string } {
  const texts: string[] = [];
  const numbers: number[] = [];

  for (const [offset, raw] of lines.slice(0, index).reverse().entries()) {
    const trimmed = raw.trim();

    if (!trimmed.startsWith("#")) break;

    texts.unshift(trimmed.replace(/^#\s?/, ""));
    numbers.unshift(index - offset);
  }

  return { numbers, text: texts.join(" ").trim() };
}

/** pnpm が版を名指しして外す、公開からの経過時間で効く 2 つの窓。冷却期間と trust policy。 */
const PNPM_EXEMPTION_KEYS = ["minimumReleaseAgeExclude", "trustPolicyExclude"] as const;

/** 字下げの無い、コメントでも並びの項目でもない行。YAML の最上位のキーが始まる行。 */
const TOP_LEVEL_LINE = /^(?![\s#]|-(?:\s|$))./;

/**
 * 窓の免除（pnpm）。宣言は `PNPM_EXEMPTION_KEYS` の各項目、理由は直上のコメント塊と行末のコメント。
 *
 * @remarks
 * pnpm の宣言は文字列の並びで、理由を載せる欄を持ちません。同じファイルの `overrides` と同じく
 * コメントに書き、宣言の行を生の行から突き止めて添えます。**突き止められない項目は条件を空にして
 * 載せます** —— flow 記法（`[a@1]`）で書かれた項目は行を持たず、様式違反として `rules.ts` が
 * 落とします。
 *
 * @param root - 読みに行くリポジトリの根
 * @returns 宣言と、宣言単位の読み取りが消費した行。消費した行はコメント行の読み取りから外す
 */
function pnpmExemptions(root: string): {
  readonly suppressions: readonly Suppression[];
  readonly consumed: ReadonlySet<number>;
} {
  const text = read(root, PNPM_PATH);
  const document = parsed<Partial<Record<(typeof PNPM_EXEMPTION_KEYS)[number], unknown>>>(
    text,
    parseYaml,
  );
  const lines = text.split(/\r?\n/);
  const consumed = new Set<number>();

  const suppressions = PNPM_EXEMPTION_KEYS.flatMap((key) => {
    const declared = document?.[key];
    const entries = Array.isArray(declared)
      ? declared.filter((entry): entry is string => typeof entry === "string")
      : [];

    return keyExemptions(lines, key, entries, consumed);
  });

  return { suppressions, consumed };
}

/**
 * 1 つのキーの免除を、そのキーの行から次の最上位のキーまでの間で突き止める。
 *
 * @param lines - `pnpm-workspace.yaml` の生の行
 * @param key - 免除を並べるキー
 * @param entries - そのキーの下に並んだ文字列の項目
 * @param consumed - 突き止めた宣言とコメントの行を書き足す
 * @returns 項目ごとの宣言。行を突き止められない項目は条件を空にする
 */
function keyExemptions(
  lines: readonly string[],
  key: string,
  entries: readonly string[],
  consumed: Set<number>,
): readonly Suppression[] {
  const keyLine = lines.findIndex((line) => line.startsWith(`${key}:`));
  const nextKey = lines.findIndex((line, at) => at > keyLine && TOP_LEVEL_LINE.test(line));
  const searchUntil = keyLine === -1 ? 0 : nextKey === -1 ? lines.length : nextKey;
  let searchFrom = keyLine + 1;

  return entries.map((entry): Suppression => {
    const pattern = listItemLine(entry);
    const found = lines
      .map((line, at) => ({
        at,
        match: at >= searchFrom && at < searchUntil ? pattern.exec(line) : null,
      }))
      .find((candidate): candidate is { at: number; match: RegExpExecArray } => {
        return candidate.match !== null;
      });

    if (found === undefined) {
      return {
        source: PNPM_PATH,
        subject: entry,
        condition: "",
        kind: "window-exemption",
        versionForm: "selector",
      };
    }

    searchFrom = found.at + 1;

    const trailing = (found.match[1] ?? "").trim();
    const block = commentBlockAbove(lines, found.at);

    for (const number of [...block.numbers, found.at + 1]) consumed.add(number);

    return {
      source: PNPM_PATH,
      subject: entry,
      condition: [block.text, trailing].filter((part) => part !== "").join(" "),
      kind: "window-exemption",
      versionForm: "selector",
    };
  });
}

/**
 * 冷却期間の免除（mise）。宣言は pin の直上のコメント塊にある `tools-cooldown-ignore:`。
 *
 * @remarks
 * 読み方は [`lib/mise-pins.ts`](../lib/mise-pins.ts) が持ち、冷却の検査と同じ関数を通します。
 *
 * @param root - リポジトリの根
 * @returns 免除を持つ pin ごとの宣言
 */
function miseExemptions(root: string): readonly Suppression[] {
  const pins = parsed<readonly MisePin[]>(read(root, MISE_FILE), readPins);

  return (pins ?? []).flatMap((pin): Suppression[] =>
    pin.ignore === null
      ? []
      : [
          {
            source: MISE_FILE,
            subject: pinId(pin),
            condition: pin.ignore.condition,
            kind: "window-exemption",
            versionForm: "pin",
          },
        ],
  );
}

/**
 * 条件をコメントに持つ面（`COMMENT_BORNE_PATHS`）から、日付を含む行を拾う。
 *
 * @param root - リポジトリの根
 * @param consumed - 面ごとに、宣言単位の読み取りが既に読んだ行。二重に載せない
 * @returns 日付を含む行ごとの宣言。対象は `L<行>`
 */
function commentBorneSuppressions(
  root: string,
  consumed: ReadonlyMap<string, ReadonlySet<number>>,
): readonly Suppression[] {
  return COMMENT_BORNE_PATHS.flatMap((source) => {
    const skipped = consumed.get(source) ?? new Set<number>();

    return read(root, source)
      .split(/\r?\n/)
      .map((line, index) => ({ text: line.trim(), number: index + 1 }))
      .filter(({ text, number }) => DATE_IN_LINE.test(text) && !skipped.has(number))
      .map(({ text, number }) => ({ source, subject: `L${number}`, condition: text }));
  });
}

/**
 * 抑止の宣言を、面をまたいで 1 つの一覧へ均す。
 *
 * @param root - 読みに行くリポジトリの根。既定は自分が置かれているリポジトリ
 * @returns すべての面の宣言
 */
export function scanSuppressions(root: string = REPO_ROOT): readonly Suppression[] {
  const pnpm = pnpmExemptions(root);

  return [
    ...osvSuppressions(root),
    ...trivySuppressions(root),
    ...bearerSuppressions(root),
    ...zapSuppressions(root),
    ...pnpm.suppressions,
    ...miseExemptions(root),
    ...commentBorneSuppressions(root, new Map([[PNPM_PATH, pnpm.consumed]])),
  ];
}
