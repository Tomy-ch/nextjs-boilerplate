import Link from "next/link";

import { Button } from "@/components/design-system/action/button/button";
import { BUTTON_SIZE } from "@/components/design-system/action/button/button.definition";
import { CHECKOUT_PATH } from "@/features/checkout/facade/paths/paths";
import type { Cart } from "@/model/cart/cart";
import { withPartSpan } from "@/observability/render-span";
import { canCheckout } from "../../checkout";

/** `CartCheckoutLink` の props。 */
export type CartCheckoutLinkProps = {
  /** 進める先のカート。 */
  cart: Cart;
  /**
   * 器に合わせた大きさ。脇の領域は小さく、全画面は既定。
   *
   * @defaultValue `BUTTON_SIZE.DEFAULT`
   */
  size?: (typeof BUTTON_SIZE)[keyof typeof BUTTON_SIZE];
};

const LABEL = "購入手続きへ";

/**
 * 購入手続きへ進む操作。
 *
 * @remarks
 * **買える明細が 1 つも無ければ押せません**（判定は [`canCheckout`](../../checkout.ts)）。押せない
 * 状態は link のままにせず button にします
 * （[spec](../../../../../docs/spec/route/shop/cart/page.screen.md#how-operations-look)）。
 *
 * @see Storybook `Features/Cart/CheckoutLink`
 */
export const CartCheckoutLink = withPartSpan(
  "features/cart/ui/checkout-link/checkout-link",
  ({ cart, size = BUTTON_SIZE.DEFAULT }: CartCheckoutLinkProps) => {
    if (!canCheckout(cart)) {
      return (
        <Button className="w-full" disabled size={size} type="button">
          {LABEL}
        </Button>
      );
    }

    return (
      <Button asChild className="w-full" size={size}>
        <Link href={CHECKOUT_PATH}>{LABEL}</Link>
      </Button>
    );
  },
);
