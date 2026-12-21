// 撤去の純ロジック。ファイル入出力と git は入口([index.ts](index.ts))が持つ。
//
// pin の孤児判定は宣言ではなく「撤去後に残る本文が参照しているか」を数える。宣言で持つと、同じ
// action を別の workflow が使い始めた日に宣言だけが古くなる —— `github/codeql-action` が実際に
// その形で、CodeQL を撤去しても他の複数の workflow が `upload-sarif` で使い続ける。
//
// 文書の書き換えは**完全一致に限り、一致しなければ投げる**（理由は [scanner-manifest.ts](scanner-manifest.ts)）。

/** 宣言した本文が現物に無いことを表す。 */
export class MissingDeclarationError extends Error {
  /**
   * 見つからなかった宣言を文言に載せて作る。
   *
   * @param file - 宣言の対象ファイル
   * @param kind - 宣言の種類（塊・語句・見出し）
   * @param needle - 見つからなかった本文
   */
  constructor(file: string, kind: string, needle: string) {
    super(`${file}: 宣言した${kind}が見つかりません（文書が動いた可能性があります）: ${needle}`);
    this.name = "MissingDeclarationError";
  }
}

/** 宣言した見出しが Markdown の見出しの形をしていないことを表す。 */
export class MalformedHeadingError extends Error {
  /**
   * 見出しの形でない宣言を文言に載せて作る。
   *
   * @param file - 宣言の対象ファイル
   * @param heading - 見出しとして宣言された行
   */
  constructor(file: string, heading: string) {
    super(`${file}: 宣言した見出しが Markdown の見出しではありません: ${heading}`);
    this.name = "MalformedHeadingError";
  }
}

/**
 * 完全一致した最初の 1 箇所を、置換後の語句へ差し替える。
 *
 * @param content - 書き換える本文
 * @param needle - 差し替える語句
 * @param replacement - 置換後の語句
 * @param file - 本文のファイル（エラーの文言に使う）
 * @param kind - 宣言の種類（エラーの文言に使う）
 * @returns 差し替えた本文
 * @throws MissingDeclarationError 一致が無いとき。
 */
export function replaceExact(
  content: string,
  needle: string,
  replacement: string,
  file: string,
  kind: string,
): string {
  const at = content.indexOf(needle);

  if (at === -1) throw new MissingDeclarationError(file, kind, needle.trim().slice(0, 80));

  return content.slice(0, at) + replacement + content.slice(at + needle.length);
}

/**
 * 見出しと本文を、次の同レベル以上の見出しの直前まで落とす。
 *
 * @remarks
 * 見出しの手前の空行は残します。直前の要素との区切りであって消える節の持ち物ではなく、巻き込むと
 * 隣り合う 2 節を続けて消したときに区切りが尽きて markdownlint の MD022 を割ります。
 *
 * 見出しの形をしていない文字列は、本文に同じ行があっても受け付けません。level が決まらないまま
 * 続けると、どの見出しも境界と見なされず、宣言した行から本文の終端までを黙って落とします。
 *
 * @param content - 書き換える本文
 * @param heading - 落とす節の見出し行
 * @param file - 本文のファイル（エラーの文言に使う）
 * @returns 節を落とした本文
 * @throws MalformedHeadingError 宣言が見出しの形をしていないとき。
 * @throws MissingDeclarationError 見出しが無いとき。
 */
export function removeSection(content: string, heading: string, file: string): string {
  const level = /^(#+)\s/.exec(heading)?.[1]?.length;

  if (level === undefined) throw new MalformedHeadingError(file, heading);

  const lines = content.split("\n");
  const start = lines.indexOf(heading);

  if (start === -1) throw new MissingDeclarationError(file, "見出し", heading);

  let end = lines.length;

  for (let i = start + 1; i < lines.length; i += 1) {
    const match = /^(#+)\s/.exec(lines[i] as string);

    if (match !== null && (match[1] as string).length <= level) {
      end = i;
      break;
    }
  }

  return [...lines.slice(0, start), ...lines.slice(end)].join("\n");
}

/**
 * pin のキーから `owner/repo` を取り出す。
 *
 * @remarks
 * `uses:` はサブパス付き（`github/codeql-action/upload-sarif`）でも書けるため、参照の有無は版を
 * 外した `owner/repo` で数えます。
 *
 * @param key - pin のキー（`owner/repo@version` の形）
 * @returns 版を外したキー
 */
export function repoOf(key: string): string {
  const at = key.lastIndexOf("@");

  return at === -1 ? key : key.slice(0, at);
}

/**
 * 撤去後に残る本文のどれかが、その action を参照しているか。
 *
 * @param action - pin のキー
 * @param survivingContents - 撤去後に残る workflow の本文
 * @returns 参照していれば真
 */
export function isPinReferenced(action: string, survivingContents: readonly string[]): boolean {
  const repo = repoOf(action);

  return survivingContents.some((content) => content.includes(`uses: ${repo}`));
}

/** 文書 1 件に残った製品名。 */
export type Mention = {
  file: string;
  line: number;
  text: string;
};

/**
 * 撤去した製品の名前が残っている行を拾う。
 *
 * @remarks
 * **書き換えずに報告します。**宣言で落とす塊・語句・節は {@link replaceExact} と
 * {@link removeSection} が始末済みで、ここが拾うのはそこに宣言の無い言及です。撤去後も真であり
 * 続ける記述（他の検査が使い続ける pin への言及など）が含まれるため、落とす判断は読み手が持ちます。
 *
 * @param file - 本文のファイル
 * @param content - 本文
 * @param patterns - 拾う製品名
 * @returns 製品名を含む行
 */
export function findMentions(
  file: string,
  content: string,
  patterns: readonly string[],
): readonly Mention[] {
  return content
    .split("\n")
    .map((text, index) => ({ file, line: index + 1, text }))
    .filter(({ text }) => patterns.some((pattern) => text.includes(pattern)));
}
