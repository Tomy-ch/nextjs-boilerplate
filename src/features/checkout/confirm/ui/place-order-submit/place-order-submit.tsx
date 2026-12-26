"use client";

import { FormFeedback } from "@/components/app-starter/form-feedback/form-feedback";
import { Button } from "@/components/design-system/action/button/button";

import { usePlaceOrderState } from "../place-order-state/place-order-state";

/** {@link PlaceOrderSubmit} の props。 */
export type PlaceOrderSubmitProps = {
  /** 見えている文言。 */
  label: string;
  /** 確定できる明細があるか。無ければ押せない。 */
  orderable: boolean;
  /**
   * 器の幅いっぱいに広げるか。集計の中では主操作として広げ、確かめの footer では文言の幅に収める。
   *
   * @defaultValue false
   */
  fullWidth?: boolean;
};

const PENDING_LABEL = "注文を確定しています";
const FAILURE_TITLE = "注文を確定できませんでした";
const OPEN_OUTCOME_TITLE = "結果を確認できませんでした";

/**
 * 購入を確定する送信部。
 *
 * @remarks
 * 待っているかは `../place-order-state` から採ります（`useFormStatus` を使わない理由もそこにあります）。
 *
 * 送信中の見せ方と、そのあいだ押せなくすることは `Button` が持ちます。ここが渡すのは、待って
 * いることを支援技術へ伝える文言だけです。
 *
 * この画面では鍵が同じなので二度押しても購入は増えませんが、**それを理由に押せるまま残しません**
 * （押せなくする理由は `Button` の `pending`）。
 */
export function PlaceOrderSubmit({ label, orderable, fullWidth = false }: PlaceOrderSubmitProps) {
  const { isPending } = usePlaceOrderState();

  return (
    <Button
      className={fullWidth ? "w-full" : undefined}
      disabled={!orderable}
      pending={isPending}
      pendingLabel={PENDING_LABEL}
      type="submit"
    >
      {label}
    </Button>
  );
}

/**
 * 確定が通らなかったことを、その操作の隣に出す。
 *
 * @remarks
 * 成立したときは何も出しません。
 */
export function PlaceOrderError() {
  const { formError, outcomeOpen } = usePlaceOrderState();

  if (formError === null) {
    return null;
  }

  return (
    <FormFeedback
      description={formError}
      title={outcomeOpen ? OPEN_OUTCOME_TITLE : FAILURE_TITLE}
      variant="destructive"
    />
  );
}
