import { cn } from "@/components/cn";
import { AlertTriangleIcon, CircleAlertIcon } from "@/components/icon";
import type { CartLineIssue } from "@/model/cart/cart";
import { cartIssueNotice } from "@/model/cart/issue-notice";

/** `CartLineIssues` の props。 */
export type CartLineIssuesProps = {
  /** 明細に立った事情。空なら何も出さない。 */
  issues: readonly CartLineIssue[];
  /** 在庫が足りない場合に、今買える上限。 */
  availableQuantity: number | null;
  /** 事情の並びの最後に足す一文。その画面で何が起きるかを言う。 */
  note: string;
};

/**
 * 明細に立った事情を、その行の中に並べる。
 *
 * @remarks
 * 事情を畳まずに並べ、最後に画面が足す一文（`note`）を弱く添えます。カートと購入確認の両方が
 * 使います。強さの段階と文言の約束は [spec](../../../../../docs/spec/route/shop/cart/page.screen.md#how-conditions-are-shown)。
 *
 * @see Storybook `Features/Cart/LineIssues`
 */
export function CartLineIssues({ issues, availableQuantity, note }: CartLineIssuesProps) {
  if (issues.length === 0) {
    return null;
  }

  return (
    <ul className="flex flex-col gap-0.5">
      {issues.map((issue) => {
        const notice = cartIssueNotice(issue, availableQuantity);

        return (
          <li
            className={cn(
              "flex items-start gap-1.5 text-xs",
              notice.blocking ? "text-destructive" : "text-warning",
            )}
            key={issue}
          >
            {notice.blocking ? (
              <CircleAlertIcon aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            ) : (
              <AlertTriangleIcon aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            )}
            {notice.message}
          </li>
        );
      })}
      <li className="text-muted-foreground text-xs">{note}</li>
    </ul>
  );
}
