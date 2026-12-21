import { marked } from "marked";

import { SanitizedDocument } from "../sanitize/sanitized-document";

/**
 * Markdown を表示できる形へ変換します。
 *
 * @remarks
 * 変換結果は常にサニタイズします。理由は [README](../../README.md#the-path-to-rendering-the-body) を参照。
 *
 * @param markdown - 表示する Markdown 本文。
 * @returns サニタイズしたドキュメント本文。
 */
export function parseMarkdownDocument(markdown: string): SanitizedDocument {
  return SanitizedDocument.from(marked.parse(markdown, { async: false }));
}
