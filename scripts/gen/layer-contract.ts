/**
 * 生成先の層が宣言している契約を、その層の README から実行時に読む。
 *
 * @remarks
 * `imports-allowed` は `architecture.ts` から導けますが、`forbidden` と `test-requirement` は
 * 層 README にしか無く、しかも `fetch` / `business-logic` のようにカーネル名でない語を含みます。
 * ここへ写すと層の宣言が 2 箇所になるため、読み取りだけを持ちます。
 */

/** 層 README の frontmatter が宣言する、生成物へ引き継ぐ値。 */
export type LayerContract = {
  /** その層が受け付けない対象。README の語をそのまま引き継ぐ。 */
  readonly forbidden: readonly string[];
  /**
   * その層のテスト責務（層別責務表を引く鍵）。
   *
   * @remarks
   * 1 つのディレクトリが複数の層を抱えるときは並びで宣言される。README の書き方（1 語か並びか）の
   * まま引き継ぐ。
   */
  readonly testRequirement: string | readonly string[];
};

/**
 * `key: [a, b]` 形式の 1 行から値を取り出す。
 *
 * @remarks
 * **行末のコメントを許します。** 層 README は `forbidden: [features] # Exception: whole-screen stories`
 * のように但し書きを添えるので、許さないと「宣言はあるのに読めない」状態になり、生成が
 * 「層の宣言を先に整えてください」で止まります。
 *
 * @param frontmatter - README の frontmatter の本文
 * @param key - 読む項目名
 * @returns 並びの各要素。その項目が並びの形で無ければ `null`
 */
function readListValue(frontmatter: string, key: string): string[] | null {
  const matched = new RegExp(String.raw`^${key}:\s*\[([^\]]*)\]\s*(?:#.*)?$`, "m").exec(
    frontmatter,
  )?.[1];

  if (matched === undefined) {
    return null;
  }

  return matched
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
}

/**
 * `key: value` 形式の 1 行から値を取り出す。
 *
 * @remarks
 * {@link readListValue} と同じく**行末のコメントを許します**。片方だけが許すと、同じ frontmatter の
 * 中で但し書きを添えてよい行と添えると読めなくなる行が混在し、書く側からは見分けが付きません。
 *
 * @param frontmatter - README の frontmatter の本文
 * @param key - 読む項目名
 * @returns 値。その項目が無ければ `null`
 */
function readScalarValue(frontmatter: string, key: string): string | null {
  return new RegExp(String.raw`^${key}:\s*(\S+)\s*(?:#.*)?$`, "m").exec(frontmatter)?.[1] ?? null;
}

/**
 * 層 README の本文から契約を読む。
 *
 * @param readmeText - 層 README の全文。frontmatter を含む。
 * @returns 読み取れた契約。frontmatter が無い / 必要な宣言が欠けている場合は `null`。
 */
export function readLayerContract(readmeText: string): LayerContract | null {
  const frontmatter = /^---\n([\s\S]*?)\n---/.exec(readmeText)?.[1];

  if (frontmatter === undefined) {
    return null;
  }

  const forbidden = readListValue(frontmatter, "forbidden");
  const testRequirement =
    readListValue(frontmatter, "test-requirement") ??
    readScalarValue(frontmatter, "test-requirement");

  if (forbidden === null || testRequirement === null) {
    return null;
  }

  return { forbidden, testRequirement };
}
