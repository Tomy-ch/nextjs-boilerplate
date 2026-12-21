import ts from "typescript";

/**
 * 名前の付いた関数が TSDoc の枠を持っているかを見る。
 *
 * @remarks
 * 規約は `docs/rules.md#comments`が持ちます。ここが見るのは**宣言の形から決まる分**
 * だけです —— 要約の有無と、引数を持つ関数の `@param`。`@returns` は見ません：戻り値の種別は
 * 型注釈を持たない関数では宣言の形から決まらず、「書かない」と決まっている場合（`void` を返す
 * 関数、JSX を返す component）と見分けられません。
 *
 * 対象から外すもの（framework が呼ぶ export、テストファイル、object literal・`implements` クラスの
 * メソッド）は規約が名指ししている。判定は `typeCarriesTheDoc` と `SKIPPED` / `isFrameworkFile` が
 * 持つ。
 */

/** framework が名前で呼ぶファイル。ここの export は、人が名前で呼ぶ読み手を持たない。 */
const FRAMEWORK_BASENAMES: ReadonlySet<string> = new Set([
  "apple-icon",
  "default",
  "error",
  "global-error",
  "icon",
  "instrumentation",
  "layout",
  "loading",
  "manifest",
  "middleware",
  "not-found",
  "opengraph-image",
  "page",
  "proxy",
  "robots",
  "route",
  "sitemap",
  "template",
  "twitter-image",
]);

/** 走査から外すファイル。意図を別の場所が運ぶものと、契約からの生成物。 */
const SKIPPED = /\.test\.tsx?$|\.stories\.tsx?$|^src\/adapters\/gen\//;

/** 欠けている枠 1 件。 */
export interface MissingFrame {
  /** リポジトリ相対のパス。 */
  readonly file: string;
  /** 1 始まりの行。 */
  readonly line: number;
  /** 関数の名前。 */
  readonly name: string;
  /** 何が欠けているか。 */
  readonly missing: "doc" | "param";
}

/**
 * その名前で framework が呼ぶファイルか。
 *
 * @param file - リポジトリ相対のパス
 * @returns framework が名前で呼ぶファイルなら true
 */
function isFrameworkFile(file: string): boolean {
  const basename = file.slice(file.lastIndexOf("/") + 1);

  return FRAMEWORK_BASENAMES.has(basename.replace(/\.(tsx|ts)$/, "").replace(/\.dev$/, ""));
}

/**
 * doc comment を持つ宣言か。`const f = …` の doc は、包む文の側に付く。
 *
 * @param node - 宣言の節点
 * @returns doc comment を持てば true
 */
function documented(node: ts.Node): boolean {
  return ts.getJSDocCommentsAndTags(node).length > 0;
}

/**
 * `@param` を持つ doc comment か。
 *
 * @param node - 宣言の節点
 * @returns `@param` を持てば true
 */
function hasParamTag(node: ts.Node): boolean {
  return ts.getJSDocTags(node).some((tag) => tag.tagName.text === "param");
}

/**
 * 読み手の hover が、この実装ではなく型のメンバーへ解決されるか。
 *
 * @remarks
 * object literal は文脈の型が、`implements` を持つクラスはその型が、呼び出し地点の hover を
 * 占めます。どちらも doc は型の側が持ち、実装は持ちません。
 *
 * @param node - 関数の宣言の節点
 * @returns doc を型の側が持つなら true
 */
function typeCarriesTheDoc(node: ts.Node): boolean {
  const { parent } = node;

  if (ts.isObjectLiteralExpression(parent)) {
    return true;
  }

  return (
    (ts.isClassDeclaration(parent) || ts.isClassExpression(parent)) &&
    (parent.heritageClauses ?? []).some(
      (clause) => clause.token === ts.SyntaxKind.ImplementsKeyword,
    )
  );
}

/** 名前の付いた関数 1 つ。 */
interface Named {
  readonly node: ts.Node;
  readonly name: string;
  readonly parameters: readonly ts.ParameterDeclaration[];
}

/**
 * 名前の付いた関数を集める。
 *
 * @param source - 構文木の根。
 * @returns 宣言の節点・名前・引数。同じ名前の関数宣言が続く（多重定義）ときは最初の 1 つだけ。
 */
function namedFunctions(source: ts.SourceFile): Named[] {
  const found: Named[] = [];
  const seen = new Set<string>();

  /**
   * 節点を降りながら、名前の付いた関数を集める。
   *
   * @param node - 見る節点
   */
  function visit(node: ts.Node): void {
    if (ts.isFunctionDeclaration(node) && node.name !== undefined) {
      // 多重定義は先頭の宣言だけが doc を持つ。呼び出し地点の hover もそちらを出す。
      if (!seen.has(node.name.text)) {
        seen.add(node.name.text);
        found.push({ name: node.name.text, node, parameters: node.parameters });
      }
    } else if (ts.isMethodDeclaration(node) && ts.isIdentifier(node.name)) {
      if (!typeCarriesTheDoc(node)) {
        found.push({ name: node.name.text, node, parameters: node.parameters });
      }
    } else if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      const { initializer } = node;

      if (initializer !== undefined && ts.isFunctionLike(initializer)) {
        found.push({ name: node.name.text, node, parameters: initializer.parameters });
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(source);

  return found;
}

/**
 * 読み手に名前が見える引数の数。
 *
 * @remarks
 * 分割代入で受ける引数は数えません。読み手に見える名前が無く、各メンバーの doc は型の側が
 * 持つためです（{@link typeCarriesTheDoc} と同じ原理）。`@param` を求めても、書けるのは
 * 定型文だけになります。
 *
 * @param parameters - その宣言が受け取る引数。
 * @returns 名前で受けている引数の数。
 */
function namedParameterCount(parameters: readonly ts.ParameterDeclaration[]): number {
  return parameters.filter((parameter) => ts.isIdentifier(parameter.name)).length;
}

/**
 * ファイル 1 つから、枠を欠いた関数を集める。
 *
 * @param file - リポジトリ相対のパス。対象外の判定に使う。
 * @param source - そのファイルの中身。
 * @returns 欠けている箇所。対象外のファイルと、欠けが無いファイルは空。
 */
export function findMissingFrames(file: string, source: string): MissingFrame[] {
  if (SKIPPED.test(file) || isFrameworkFile(file)) {
    return [];
  }

  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);

  return namedFunctions(tree).flatMap(({ node, name, parameters }): MissingFrame[] => {
    const line = tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1;

    if (!documented(node)) {
      return [{ file, line, missing: "doc", name } as const];
    }

    if (namedParameterCount(parameters) > 0 && !hasParamTag(node)) {
      return [{ file, line, missing: "param", name } as const];
    }

    return [];
  });
}

/**
 * 欠けている箇所を、そのまま読める 1 つの文字列へ組む。
 *
 * @param found - {@link findMissingFrames} が集めた箇所。
 * @returns 1 行 1 件の報告。
 */
export function formatMissingFrames(found: readonly MissingFrame[]): string {
  const label = { doc: "要約が無い", param: "`@param` が無い" } as const;

  return found
    .map(({ file, line, missing, name }) => `${file}:${line} ${name} — ${label[missing]}`)
    .join("\n");
}
