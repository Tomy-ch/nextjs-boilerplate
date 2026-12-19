import type { Element, Nodes } from "hast";

const MERMAID_CLASS_NAME = "language-mermaid";

/**
 * ノード以下のテキストを出現順に連結します。
 *
 * @param node - 連結の起点となるノード。
 * @returns ノード以下のテキスト。テキストがなければ空文字列。
 */
function textOf(node: Nodes): string {
  if (node.type === "text") {
    return node.value;
  }

  return "children" in node ? node.children.map(textOf).join("") : "";
}

/**
 * 要素のクラス名を一覧に揃えます。
 *
 * @param node - クラス名を読む要素。
 * @returns クラス名の一覧。`className` が文字列でも配列でもなければ空配列。
 */
function classNamesOf(node: Element): string[] {
  const className: unknown = node.properties.className;

  if (Array.isArray(className)) {
    return className.map(String);
  }

  return typeof className === "string" ? className.split(/\s+/) : [];
}

/**
 * `pre` が包んでいる mermaid 図の原文を取り出します。
 *
 * @param node - 判定する要素。
 * @returns mermaid のフェンスなら原文。そうでなければ `undefined`。
 */
export function mermaidSourceOf(node: Element): string | undefined {
  if (node.tagName !== "pre" || node.children.length !== 1) {
    return undefined;
  }

  const [child] = node.children;

  if (child?.type !== "element" || child.tagName !== "code") {
    return undefined;
  }

  return classNamesOf(child).includes(MERMAID_CLASS_NAME) ? textOf(child) : undefined;
}
