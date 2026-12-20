import type { Rule } from "eslint";

/**
 * `src/components/README.md#font-weight` が定める太さの直接指定を検査する。
 *
 * 文字列リテラルとテンプレートリテラルの静的な部分を読む。テストと Story の除外は
 * `eslint.config.ts` が持つ。`font-normal` は強調を解除するため検査の対象外。
 */
const RAW_WEIGHT = /\bfont-(thin|extralight|light|medium|semibold|bold|extrabold|black)\b/;

const noRawFontWeight: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: "強調は font-emphasis で書く",
    },
    schema: [],
    messages: {
      noRawFontWeight:
        "太さを直に指定しないでください（{{ utility }}）。強調は font-emphasis を使います。書体が持たない段は丸められ、強調になりません。",
    },
  },
  create(context) {
    /**
     * 文字列の値に太さの直接指定が含まれていれば報告する。
     *
     * @param node - 報告先のノード
     * @param value - 検査する値。文字列でなければ何もしない
     */
    function check(node: Rule.Node, value: unknown): void {
      if (typeof value !== "string") {
        return;
      }

      const found = RAW_WEIGHT.exec(value);

      if (found !== null) {
        context.report({ node, messageId: "noRawFontWeight", data: { utility: found[0] } });
      }
    }

    return {
      Literal(node) {
        check(node, node.value);
      },
      TemplateElement(node) {
        check(node as unknown as Rule.Node, node.value.cooked);
      },
    };
  },
};

export default noRawFontWeight;
