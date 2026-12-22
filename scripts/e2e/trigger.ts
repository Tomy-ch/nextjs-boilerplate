import type { Change } from "../lib/numstat";
import { matchesPathRule, type PathRule } from "../lib/path-rule";

/** 差分に対する判定。 */
export type Trigger =
  | {
      readonly kind: "force";
      /** なぜ回すのか。人が読む。 */
      readonly reasons: readonly string[];
    }
  | {
      /** 保護ブランチでの実行に任せる。 */
      readonly kind: "skip";
    };

/**
 * 待たずに回す理由。
 *
 * @remarks
 * 起動条件の判断は [README](../../.github/workflows/README.md) の Deferred Checks が持ちます。
 */
const FORCE_RULES: readonly PathRule[] = [
  {
    globs: ["src/app/**/layout.tsx", "src/components/shell/**/*"],
    reason: "器（layout と、それが組む shell の部品）が動いています。全ての画面がこれを通ります",
  },
  {
    globs: ["src/app/globals.css", "src/components/design-system/foundation/**/*.css"],
    reason:
      "全ての画面が読む土台の CSS が動いています。1 つの宣言で全画面の折り返しと貼り付きが動きます",
  },
  {
    globs: ["e2e/lib/screens.ts"],
    reason: "画面の宣言が動いています。まだ基準画像を持たない画面があるかもしれません",
  },
  {
    globs: [
      "src/app/dev/session/page.dev.tsx",
      "src/features/dev-session/view.tsx",
      "src/features/dev-session/ui/current-session/current-session.tsx",
      "src/features/dev-session/ui/session-form/session-form.tsx",
    ],
    reason: "開発用セッション画面が動いています。PR で画面の基準画像と比較します",
  },
] as const;

/**
 * 差分から、その PR でジャーニーと画面の比較を回すべきかを決める。
 *
 * @remarks
 * 全数は保護ブランチへの merge と日次が持ちます（`.github/workflows/README.md` の Deferred Checks）。
 * ここが答えるのは**その待ち方では遅すぎる差分かどうか**だけで、
 * [`../lighthouse/trigger.ts`](../lighthouse/trigger.ts) と同じ位置にいます。
 *
 * **待たせる代償は、検出が 1 merge 遅れることだけではありません** —— 基準画像の撮り直しは PR の
 * 実行が出した報告にしか乗らないため（`baseline/README.md`）、merge 後に食い違うと撮り直す相手を
 * 名指しできる PR がもう居ません。この非対称が線を決めています。
 *
 * mock の応答やジャーニーの差分に検査を勧める判定は
 * [`../deferred-checks/recommend.ts`](../deferred-checks/recommend.ts) が持ちます。
 *
 * @param changes - 変更されたファイルと、その変更行数。
 * @returns 回す理由を持つ `force`、または保護ブランチに任せる `skip`
 */
export function decideTrigger(changes: readonly Change[]): Trigger {
  const paths = changes.map((change) => change.path);
  const reasons = FORCE_RULES.filter((rule) => matchesPathRule(rule, paths)).map(
    (rule) => rule.reason,
  );

  return reasons.length > 0 ? { kind: "force", reasons } : { kind: "skip" };
}
