/**
 * `$GITHUB_OUTPUT` へ書く行を組み立てる。
 *
 * @remarks
 * 行の区切りを侵さない値の条件は `scripts/README.md` の「What Its Tests Owe」を参照。
 */

const LINE_BREAK = /[\r\n]/;

/**
 * 出力の行を、そのまま追記できる 1 つの文字列にする。
 *
 * @param lines - `名前=値` の並び
 * @returns 追記用の文字列。行があれば末尾に改行を付け、行がなければ空文字列。
 * @throws いずれかの行が改行を含むとき
 */
export function formatOutputLines(lines: readonly string[]): string {
  for (const line of lines) {
    if (LINE_BREAK.test(line)) {
      throw new Error(`出力へ改行を含む値が渡されました: ${line.split(LINE_BREAK)[0]}`);
    }
  }

  return lines.map((line) => `${line}\n`).join("");
}
