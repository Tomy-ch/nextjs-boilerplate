import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Rule } from "eslint";

import { HTTP_CLIENT_FACTORY } from "../architecture";
import { isServerCacheDirective } from "./cache-directive";
import { isTypeOnly, moduleSpecifiers, resolveModule } from "./module-resolution";

/**
 * サーバに保存されるキャッシュを持つモジュールから、user-scoped な取得の口を import させないルール
 * （規約は `docs/rules.md#data-classification` が持つ）。
 *
 * `use cache: private` はサーバへ保存されないので対象外。
 *
 * **判定は直接の import と、その 1 段先までを見る。** 取得の口を並べるモジュールは分類の綴りを
 * 持たず接続口を引くだけなので、直接の import だけでは届かない。1 段先で数えないのは client を
 * 組む kernel（`architecture.ts` の `HTTP_CLIENT_FACTORY`）だけで、直接 import したときは kernel
 * 自身も当たる。
 *
 * **判定の単位はモジュールであって、import した名前ではない。** 名前ごとの到達可能性は追わない。
 */

/** 取得の口が user-scoped を名乗る綴り。 */
const USER_SCOPED_DECLARATION = /scope:\s*"user-scoped"/;

/**
 * そのモジュールか、それが引く 1 段先のモジュールが user-scoped な取得の口を宣言しているか。
 *
 * 1 段先の綴りは、綴りを書いた 1 段目のファイルを起点に解決する。
 *
 * @param path - import 先の実ファイル
 * @param cwd - リポジトリの根
 * @returns 宣言していれば true
 */
function reachesUserScopedClient(path: string, cwd: string): boolean {
  const source = readFileSync(path, "utf8");

  if (USER_SCOPED_DECLARATION.test(source)) {
    return true;
  }

  const factory = resolve(cwd, HTTP_CLIENT_FACTORY);

  return moduleSpecifiers(source, path).some((specifier) => {
    const next = resolveModule(specifier, path, cwd);

    return (
      next !== undefined &&
      next !== factory &&
      USER_SCOPED_DECLARATION.test(readFileSync(next, "utf8"))
    );
  });
}

const noUserScopedInCachedModule: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: "サーバに保存されるキャッシュから user-scoped な取得の口を引かない",
    },
    schema: [],
    messages: {
      noUserScopedInCachedModule:
        "`{{specifier}}` は主体に紐づく取得の口を持つモジュールです。`use cache` の下から引くと、ある主体の値が別の主体へ配られます。取得を穴（Suspense の内側）へ落とすか、`use cache: private` を選んでください。口ではなく同居している純粋な変換だけが要るなら、その変換を別のモジュールへ出してください。",
    },
  },
  create(context) {
    const imports: { node: Rule.Node; specifier: string }[] = [];
    let cached = false;

    return {
      Literal(node) {
        if (
          node.parent.type === "ExpressionStatement" &&
          typeof node.value === "string" &&
          isServerCacheDirective(node.value)
        ) {
          cached = true;
        }
      },
      ImportDeclaration(node) {
        if (
          isTypeOnly(node, "importKind") ||
          (node.specifiers.length > 0 &&
            node.specifiers.every((specifier) => isTypeOnly(specifier, "importKind")))
        ) {
          return;
        }

        imports.push({ node, specifier: String(node.source.value) });
      },
      "Program:exit"() {
        if (!cached) {
          return;
        }

        for (const { node, specifier } of imports) {
          const path = resolveModule(specifier, context.filename, context.cwd);

          if (path !== undefined && reachesUserScopedClient(path, context.cwd)) {
            context.report({ node, messageId: "noUserScopedInCachedModule", data: { specifier } });
          }
        }
      },
    };
  },
};

export default noUserScopedInCachedModule;
