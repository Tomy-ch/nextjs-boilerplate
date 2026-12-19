import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import ts from "typescript";

/** import の綴りに足して実ファイルを探す接尾辞。 */
const MODULE_SUFFIXES: readonly string[] = [".ts", ".tsx", "/index.ts", "/index.tsx"];

/**
 * import の綴りから、拡張子を除いた実ファイルの位置を組む。組めない綴りは `undefined`。
 *
 * 扱うのは別名（`@/`）と相対だけで、素の package 名はここで落ちる。
 *
 * @param specifier - import の綴り
 * @param filename - 綴りを書いたファイル。相対の綴りはここを起点にする
 * @param cwd - リポジトリの根
 * @returns 拡張子を除いた実ファイルの位置
 */
function moduleBase(specifier: string, filename: string, cwd: string): string | undefined {
  if (specifier.startsWith("@/")) {
    return join(cwd, "src", specifier.slice("@/".length));
  }

  if (specifier.startsWith(".")) {
    return resolve(dirname(filename), specifier);
  }

  return undefined;
}

/**
 * import の綴りを実ファイルへ解決する。解決できなければ `undefined`。
 *
 * 見るのはこのリポジトリのソースだけである。依存パッケージは呼び出し側が探す宣言を持たない
 * うえ、解決に `node_modules` の探索が要る。相対の綴りは `filename` を起点に解決するので、
 * 1 段先を読むときは綴りを書いた 1 段目のファイルを渡す。
 *
 * @param specifier - import の綴り
 * @param filename - 綴りを書いたファイル
 * @param cwd - リポジトリの根
 * @returns 実ファイルの絶対パス
 */
export function resolveModule(
  specifier: string,
  filename: string,
  cwd: string,
): string | undefined {
  const base = moduleBase(specifier, filename, cwd);

  if (base === undefined) {
    return undefined;
  }

  return MODULE_SUFFIXES.map((suffix) => `${base}${suffix}`).find((candidate) =>
    existsSync(candidate),
  );
}

/**
 * ESLint の構文木で、型だけを運ぶ宣言か。
 *
 * `importKind` / `exportKind` は TypeScript の構文木にしか無く、ESLint の型（estree）は持たない。
 *
 * @param node - import / export の宣言か、その指定子
 * @param kind - 見るプロパティ
 * @returns 型だけなら true
 */
export function isTypeOnly(node: object, kind: "importKind" | "exportKind"): boolean {
  return Reflect.get(node, kind) === "type";
}

/**
 * TypeScript の構文木で、import が型だけを取り込むか。`import type`、または指定子がすべて `type` 付きのとき。
 *
 * @param node - import 宣言
 * @returns 型だけなら true
 */
function isTypeOnlyImport(node: ts.ImportDeclaration): boolean {
  const clause = node.importClause;

  if (clause === undefined) {
    return false;
  }

  if (clause.phaseModifier === ts.SyntaxKind.TypeKeyword) {
    return true;
  }

  const bindings = clause.namedBindings;

  return (
    clause.name === undefined &&
    bindings !== undefined &&
    ts.isNamedImports(bindings) &&
    bindings.elements.length > 0 &&
    bindings.elements.every((element) => element.isTypeOnly)
  );
}

/**
 * TypeScript の構文木で、再 export が型だけを渡すか。`export type`、または指定子がすべて `type` 付きのとき。
 *
 * @param node - export 宣言
 * @returns 型だけなら true
 */
function isTypeOnlyExport(node: ts.ExportDeclaration): boolean {
  if (node.isTypeOnly) {
    return true;
  }

  const clause = node.exportClause;

  return (
    clause !== undefined &&
    ts.isNamedExports(clause) &&
    clause.elements.length > 0 &&
    clause.elements.every((element) => element.isTypeOnly)
  );
}

/**
 * 文字列リテラルの中身。文字列でなければ `undefined`。
 *
 * @param node - 綴りを置く位置の節
 * @returns 綴り
 */
function literalText(node: ts.Node | undefined): string | undefined {
  return node !== undefined && ts.isStringLiteralLike(node) ? node.text : undefined;
}

/**
 * 節が実行時に値を取り込むモジュールの綴り。取り込まない節は `undefined`。
 *
 * @param node - 構文木の節
 * @returns 綴り
 */
function valueSpecifier(node: ts.Node): string | undefined {
  if (ts.isImportDeclaration(node)) {
    return isTypeOnlyImport(node) ? undefined : literalText(node.moduleSpecifier);
  }

  if (ts.isExportDeclaration(node)) {
    return isTypeOnlyExport(node) ? undefined : literalText(node.moduleSpecifier);
  }

  if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
    return node.isTypeOnly ? undefined : literalText(node.moduleReference.expression);
  }

  if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
    return literalText(node.arguments[0]);
  }

  return undefined;
}

/**
 * ソースが実行時に取り込むモジュールの綴りを、出てきた順に並べる。
 *
 * 静的な `import … from` / `export … from`、副作用だけの `import "…"`、動的な `import("…")` を
 * 拾い、型だけの import / export は拾わない。1 段先のファイルは lint の対象ではなく ESLint が
 * 構文木を渡さないので、`typescript` の構文解析で読む。
 *
 * @param source - モジュールのソース
 * @param fileName - ソースのファイル名。拡張子で TSX として読むかが決まる
 * @returns 出てきた順の綴り
 */
export function moduleSpecifiers(source: string, fileName: string): readonly string[] {
  const specifiers: string[] = [];

  /**
   * 節とその子孫から綴りを出てきた順に集める。
   *
   * @param node - 構文木の節
   */
  const visit = (node: ts.Node): void => {
    const specifier = valueSpecifier(node);

    if (specifier !== undefined) {
      specifiers.push(specifier);
    }

    ts.forEachChild(node, visit);
  };

  visit(ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest));

  return specifiers;
}
