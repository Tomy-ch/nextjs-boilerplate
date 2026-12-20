import type { Rule } from "eslint";

/**
 * `docs/rules.md#urls-and-search-conditions` の内部リンク規則を検査する。
 *
 * 生の `<a>` で、`/` から始まる文字列リテラルを `href` に直接指定した箇所を報告する。
 */
const noInternalAnchor: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: "内部リンクには next/link を使う",
    },
    schema: [],
    messages: {
      noInternalAnchor: "内部リンクには <a> ではなく next/link を使ってください。",
    },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name.type !== "JSXIdentifier" || node.name.name !== "a") {
          return;
        }

        for (const attribute of node.attributes) {
          if (attribute.type !== "JSXAttribute" || attribute.name.type !== "JSXIdentifier") {
            continue;
          }

          if (attribute.name.name !== "href") {
            continue;
          }

          if (attribute.value?.type !== "Literal") {
            return;
          }

          if (!String(attribute.value.value).startsWith("/")) {
            return;
          }

          context.report({ node, messageId: "noInternalAnchor" });

          return;
        }
      },
    };
  },
};

export default noInternalAnchor;
