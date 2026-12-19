import type { Cart } from "@/model/cart/cart";
import { withPartSpan } from "@/observability/render-span";
import { canCheckout } from "../../checkout";
import { CartCheckoutLink } from "../checkout-link/checkout-link";
import { CartSubtotal } from "../subtotal/subtotal";

/** `CartSummaryCard` の props。 */
export type CartSummaryCardProps = {
  /** 集計するカート。 */
  cart: Cart;
};

/**
 * 小計と先へ進む導線。
 *
 * @remarks
 * 器を持ちません。広い幅では本文の脇に貼り付き、狭い幅では画面の下から出てくるため、位置は
 * 呼び出し元が決めます。
 *
 * 買える明細が 1 つも無いときは、進めない理由を添えて購入手続きへの操作を押せなくします。
 *
 * @see Storybook `Features/Cart/SummaryCard`
 */
export const CartSummaryCard = withPartSpan(
  "features/cart/ui/summary-card/summary-card",
  ({ cart }: CartSummaryCardProps) => {
    const purchasable = canCheckout(cart);

    return (
      <div className="flex flex-col gap-4">
        <CartSubtotal amount={cart.subtotalAmount} />
        <div className="flex flex-col gap-1 text-muted-foreground text-xs">
          <p>買える明細だけを合算した金額です。</p>
          <p>送料や税は購入手続きで確定します。</p>
        </div>
        {purchasable ? null : (
          <p className="text-destructive text-sm">
            今すぐ買える商品がありません。買えない明細を取り除くか、数量を減らしてください。
          </p>
        )}
        <CartCheckoutLink cart={cart} />
      </div>
    );
  },
);
