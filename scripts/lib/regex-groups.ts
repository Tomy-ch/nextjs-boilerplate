/**
 * 一致 1 件から、番号で指した捕捉群を文字列として取り出す。
 *
 * @remarks
 * 一致の配列を添字で読むと、パターンが必ず参加させる群でも型は `string | undefined` になり、
 * 読む側が毎回 `undefined` を捌く形になります。ここを通すと、参加しなかった群（`(...)?` と、
 * 選択肢の外れた側）は空文字として読めます。
 *
 * 空文字にするのは、読む側に「無い」と「空だった」の区別が要らないためです。任意の群は
 * 中身を必須にして書かれているので、空文字は参加しなかったことと同じです。
 *
 * @param match - 一致 1 件
 * @param at - 捕捉群の番号
 * @returns 捕捉群の文字列。参加しなかった群は空文字
 */
export function groupAt(match: RegExpMatchArray, at: number): string {
  return match[at] ?? "";
}

/**
 * {@link groupAt} を複数の番号へ同時に掛け、指した順の並びとして返す。
 *
 * @param match - 一致 1 件
 * @param first - 1 つ目の捕捉群の番号。2 つ目以降も同じく番号で並べる
 * @returns 指した順の捕捉群の文字列
 */
export function groupsAt(match: RegExpMatchArray, first: number): readonly [string];
export function groupsAt(
  match: RegExpMatchArray,
  first: number,
  second: number,
): readonly [string, string];
export function groupsAt(
  match: RegExpMatchArray,
  first: number,
  second: number,
  third: number,
): readonly [string, string, string];
export function groupsAt(match: RegExpMatchArray, ...at: readonly number[]): readonly string[] {
  return at.map((position) => groupAt(match, position));
}
