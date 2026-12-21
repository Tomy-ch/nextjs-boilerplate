"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import { Button } from "@/components/design-system/action/button/button";
import { idleActionState } from "@/model/action-state";

import { type CartActionState, setCartItemQuantityAction } from "../../actions";
import { CartActionError } from "../action-error/action-error";

/** `CartMatchStockButton` の props。 */
export type CartMatchStockButtonProps = {
  /** 対象の商品。 */
  productId: string;
  /** いま買える数。この数量へ合わせる。 */
  availableQuantity: number;
  /** 対象の名前。操作の読み上げを行ごとに区別するために使う。 */
  label: string;
};

/**
 * 送信部。`useFormStatus` は form の子でしか状態を読めないため切り出している。
 */
function MatchSubmit({ availableQuantity, label }: { availableQuantity: number; label: string }) {
  const { pending } = useFormStatus();

  return (
    <Button
      aria-label={`${label} を在庫の ${availableQuantity} 個に合わせる`}
      disabled={pending}
      name="quantity"
      size="sm"
      type="submit"
      value={availableQuantity}
      variant="outline"
    >
      {`在庫の ${availableQuantity} 個に合わせる`}
    </Button>
  );
}

/**
 * 数量を、いま買える数まで下げる操作。
 *
 * @remarks
 * 送る数量はボタン自身が持ちます（設定の契約）。出す条件と理由は
 * [spec](../../../../../docs/spec/route/shop/cart/page.screen.md#how-conditions-are-shown)。
 *
 * @see Storybook `Features/Cart/MatchStockButton`
 */
export function CartMatchStockButton({
  productId,
  availableQuantity,
  label,
}: CartMatchStockButtonProps) {
  const [state, formAction] = useActionState<CartActionState, FormData>(
    setCartItemQuantityAction,
    idleActionState(),
  );

  return (
    <div className="flex flex-col gap-1">
      <form action={formAction}>
        <input name="productId" type="hidden" value={productId} />
        <MatchSubmit availableQuantity={availableQuantity} label={label} />
      </form>
      <CartActionError state={state} title="数量を合わせられませんでした" />
    </div>
  );
}
