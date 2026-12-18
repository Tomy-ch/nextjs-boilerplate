"use client";

import dynamic from "next/dynamic";
import { useCallback } from "react";

import { Button } from "@/components/design-system/action/button/button";
import { XIcon } from "@/components/icon";
import type { Cart } from "@/model/cart/cart";
import { useCartStore } from "@/stores/cart-store";
import { usePendingRemovals } from "../../removal-memory";

/**
 * 中身は、この領域が出ているときにしか描かれない。
 *
 * @remarks
 * 静的に import すると、明細の操作一式（数量・削除・全消しの確認）がどの画面の最初の読み込みにも
 * 乗ります。領域が閉じている画面や空のカートでは 1 度も描かれないため、開いたときに読みます。
 */
const CartContents = dynamic(() =>
  import("../contents/contents").then((module) => module.CartContents),
);

/** `CartPanel` の props。 */
export type CartPanelProps = {
  /** 表示するカート。 */
  cart: Cart;
};

/**
 * カートの中身を本文の脇に常設する領域。
 *
 * @remarks
 * `lg` 未満では出さず、本文へ被せる `CartHeaderAction` が受け持ちます。出し分けは CSS、開閉は
 * store の要求に従います。約束は [spec](../../../../../docs/spec/route/shop/layout.screen.md#sidebar-lg-and-up)。
 *
 * @see Storybook `Features/Cart/Panel`
 */
export function CartPanel({ cart }: CartPanelProps) {
  const isOpen = useCartStore((state) => state.isOpen);
  const setOpen = useCartStore((state) => state.setOpen);
  const close = useCallback(() => setOpen(false), [setOpen]);
  const pendingRemovals = usePendingRemovals(cart.lines.map((line) => line.productId));

  if ((cart.lines.length === 0 && pendingRemovals.size === 0) || !isOpen) {
    return null;
  }

  return (
    <aside aria-label="カート" className="hidden lg:block lg:w-72 lg:shrink-0 lg:border-l">
      <div className="sticky top-14 flex max-h-[calc(100dvh-3.5rem)] flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="font-emphasis text-sm">カート</p>
          <Button
            aria-label="カートを閉じる"
            onClick={close}
            size="sm"
            type="button"
            variant="ghost"
          >
            <XIcon aria-hidden="true" className="size-4" />
          </Button>
        </div>
        <CartContents cart={cart} />
      </div>
    </aside>
  );
}
