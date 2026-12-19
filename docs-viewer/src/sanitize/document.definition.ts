import type { Schema } from "hast-util-sanitize";

/**
 * ブロックとして通すタグです。
 *
 * `h1` を含めます。面の title が持つのはファイル名由来の見出しであって文書の題ではないため、
 * 本文側の `h1` と競合しません。落とすとタグだけが外れて題のテキストが本文の冒頭へ浮きます。
 */
const DOCUMENT_BLOCK_TAG_NAMES: readonly string[] = [
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "li",
  "blockquote",
  "hr",
  "pre",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "img",
];

/** インラインとして通すタグです。 */
const DOCUMENT_INLINE_TAG_NAMES: readonly string[] = [
  "strong",
  "em",
  "s",
  "del",
  "code",
  "a",
  "br",
  "sup",
  "sub",
];

const DOCUMENT_TAG_NAMES: readonly string[] = [
  ...DOCUMENT_BLOCK_TAG_NAMES,
  ...DOCUMENT_INLINE_TAG_NAMES,
];

/** `a` の `href` と `img` の `src` に通すプロトコルです。 */
const DOCUMENT_LINK_PROTOCOLS: readonly string[] = ["http", "https", "mailto"];

/**
 * `code` の class に通す値の形です。
 *
 * コードブロックの言語表記（`language-*`）だけを通します。class 属性は任意の文字列を運べます。
 */
const DOCUMENT_CODE_CLASS_PATTERN = /^language-[\w+#.-]+$/;

/** 内容ごと取り除くタグです。 */
const DOCUMENT_STRIPPED_TAG_NAMES: readonly string[] = ["script", "style"];

/**
 * ドキュメント表示用の sanitize schema です。
 *
 * アプリ本体の `model/rich-text` より広い範囲を通します。この schema はこのパッケージから外へ
 * 出しません —— 広さを分けている理由は `docs-viewer/README.md#why-a-separate-package` が持ちます。
 *
 * `hast-util-sanitize` の既定 schema へ委ねる項目を残しません。未指定の項目は既定値で
 * 補完される仕様のため、上流の既定が広がったときに通過範囲が黙って広がることを防ぎます。
 */
export const DOCUMENT_SANITIZE_SCHEMA: Readonly<Schema> = {
  allowComments: false,
  allowDoctypes: false,
  // 構造の乱れを抑えるだけで、セキュリティの境界ではない（docs-viewer/README.md の
  // 「How the sanitization schema is decided」）。祖先が落ちた場合の子は救えない。
  ancestors: {
    li: ["ul", "ol"],
    thead: ["table"],
    tbody: ["table"],
    tr: ["table", "thead", "tbody"],
    th: ["tr"],
    td: ["tr"],
  },
  attributes: {
    a: ["href", "title"],
    img: ["src", "alt", "title"],
    code: [["className", DOCUMENT_CODE_CLASS_PATTERN]],
    ol: ["start"],
    th: ["colSpan", "rowSpan", "align"],
    td: ["colSpan", "rowSpan", "align"],
  },
  clobber: [],
  clobberPrefix: "",
  protocols: {
    href: [...DOCUMENT_LINK_PROTOCOLS],
    src: [...DOCUMENT_LINK_PROTOCOLS],
  },
  // alt を持たない図が本文へ出ると読み上げから内容が落ちる。空文字で補い、装飾として
  // 読み飛ばせる状態にする。
  required: { img: { alt: "" } },
  strip: [...DOCUMENT_STRIPPED_TAG_NAMES],
  tagNames: [...DOCUMENT_TAG_NAMES],
};
