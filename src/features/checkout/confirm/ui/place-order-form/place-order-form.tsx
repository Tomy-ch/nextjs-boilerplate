"use client";

import { IDEMPOTENCY_KEY_FIELD } from "@/model/idempotency-key";
import { COUPON_ID_FIELD } from "../../../form-fields";
import { usePlaceOrderState } from "../place-order-state/place-order-state";
import { PlaceOrderError, PlaceOrderSubmit } from "../place-order-submit/place-order-submit";

/** {@link PlaceOrderForm} の props。 */
export type PlaceOrderFormProps = {
  /** 確定できる明細があるか。無ければ押せない。 */
  orderable: boolean;
};

const LABEL = "注文を確定する";

/**
 * 購入をそのまま確定する操作。
 *
 * @remarks
 * 鍵も送信の状態も `../place-order-state` が 1 つだけ持ちます。
 *
 * 金額が変わっている場合はこの姿を使いません。確かめてから送る
 * [`PriceChangeConfirm`](../price-change-confirm/price-change-confirm.tsx) が受け持ち、
 * どちらを出すかは呼び出し元が選びます。
 */
export function PlaceOrderForm({ orderable }: PlaceOrderFormProps) {
  const { formAction, idempotencyKey, keyRef, couponId } = usePlaceOrderState();

  return (
    <form action={formAction} className="flex flex-col gap-2">
      <input name={IDEMPOTENCY_KEY_FIELD} ref={keyRef} type="hidden" value={idempotencyKey} />
      {couponId === null ? null : <input name={COUPON_ID_FIELD} type="hidden" value={couponId} />}
      <PlaceOrderSubmit fullWidth label={LABEL} orderable={orderable} />
      <PlaceOrderError />
    </form>
  );
}
