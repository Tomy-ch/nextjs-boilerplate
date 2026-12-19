import type { Rule } from "eslint";

/**
 * 太さの utility を直に書かせないルール。
 *
 * 規約そのものは `src/components/README.md#font-weight` が持つ。
 *
 * 文字列リテラルだけを見る。式で組んだ class は見送る（`no-internal-anchor` と同じ線引き）。
 *
 * test と story は対象外。除外は `eslint.config.ts` の `ignores` が持ち、理由もそこにある。
 */

/**
 * 直に書かせない utility。
 *
 * **`font-normal` は含めません。** あれは「強調しない」を明示する打ち消しで、400 はどの書体も
 * 持つため丸められません。禁じたいのは**太さを数値の段で直に指定すること**だけです。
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
