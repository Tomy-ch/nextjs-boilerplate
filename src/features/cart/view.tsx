import Link from "next/link";

import { Button } from "@/components/design-system/action/button/button";
import {
  APP_SHELL_HEADER_HEIGHT,
  APP_SHELL_STICKY_GAP,
} from "@/components/shell/app-shell/app-shell.definition";
import { PRODUCT_LIST_PATH } from "@/features/products/facade/list-url/list-url";
import type { Cart } from "@/model/cart/cart";
import { withScreenSpan } from "@/observability/render-span";
import { CartClearButton } from "./ui/clear-button/clear-button";
import { CartLineList } from "./ui/line-list/line-list";
import { CartLineRow } from "./ui/line-row/line-row";
import { CartRemovalNoticeList } from "./ui/removal-notice/removal-notice";
import { CartSummaryCard } from "./ui/summary-card/summary-card";
import { CartSummaryDock } from "./ui/summary-dock/summary-dock";

/** `CartView` の props。 */
export type CartViewProps = {
  /** 表示するカート。 */
  cart: Cart;
};

/**
 * カートの全画面表示。
 *
 * @remarks
 * 明細と集計を左右に分け、広い幅では集計を貼り付けます。狭い幅では画面の下から出す引き出し
 * （`CartSummaryDock`）が同じ役割を持ち、明細の下端にその余白を空けます。同じ集計を 2 か所に置きますが
 * **出るのはどちらか一方だけ**で（CSS で出し分け）、中身は `CartSummaryCard` が 1 つだけ持ちます。
 * 約束は [spec](../../../docs/spec/route/shop/cart/page.screen.md#responsive-layout)。
 */
export const CartView = withScreenSpan("features/cart/view", ({ cart }: CartViewProps) => {
  const presentProductIds = cart.lines.map((line) => line.productId);

  if (cart.lines.length === 0) {
    return (
      <div className="flex flex-col items-start gap-4 py-8">
        <CartRemovalNoticeList presentProductIds={presentProductIds} />
        <p className="text-muted-foreground">カートに商品が入っていません。</p>
        <Button asChild variant="outline">
          <Link href={PRODUCT_LIST_PATH}>商品を探す</Link>
        </Button>
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-col gap-8 pb-24 lg:flex-row lg:items-start lg:pb-0">
        <section aria-label="カートの明細" className="flex min-w-0 flex-1 flex-col gap-4">
          <CartLineList
            className="border-y"
            slots={cart.lines.map((line) => ({
              productId: line.productId,
              row: <CartLineRow key={line.productId} line={line} />,
            }))}
          />
          <div className="flex justify-end">
            <CartClearButton />
          </div>
        </section>

        <aside
          aria-label="お支払い金額"
          className="hidden w-full rounded-lg border p-4 lg:sticky lg:block lg:w-80"
          style={{ top: APP_SHELL_HEADER_HEIGHT + APP_SHELL_STICKY_GAP }}
        >
          <CartSummaryCard cart={cart} />
        </aside>
      </div>

      <CartSummaryDock>
        <CartSummaryCard cart={cart} />
      </CartSummaryDock>
    </>
  );
});
