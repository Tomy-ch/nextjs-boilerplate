import type { Rule } from "eslint";

/**
 * `docs/adr/0049-testing-strategy.md` の default export の命名規則を検査する。
 *
 * 識別子への参照と、名前付きの関数・クラスの宣言および式を通す。
 */
const noAnonymousDefaultExport: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: "default export は名前を持つ宣言か識別子参照にする",
    },
    schema: [],
    messages: {
      anonymousDefaultExport:
        "default export に名前がありません。`export default function Foo() {}` か、`const Foo = …; export default Foo;` の形にしてください。",
    },
  },
  create(context) {
    return {
      ExportDefaultDeclaration(node) {
        const declaration = node.declaration;

        if (declaration.type === "Identifier") {
          return;
        }

        const named =
          (declaration.type === "FunctionDeclaration" ||
            declaration.type === "ClassDeclaration" ||
            declaration.type === "FunctionExpression" ||
            declaration.type === "ClassExpression") &&
          declaration.id !== null;

        if (named) {
          return;
        }

        context.report({ node, messageId: "anonymousDefaultExport" });
      },
    };
  },
};

export default noAnonymousDefaultExport;
