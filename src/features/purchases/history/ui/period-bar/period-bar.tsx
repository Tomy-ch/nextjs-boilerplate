"use client";

import { type SyntheticEvent, useCallback, useId } from "react";

import { Button } from "@/components/design-system/action/button/button";

import { usePurchaseFilterDraft } from "../../filter-draft";
import { describeMissing } from "../../period-draft";
import { PurchasePeriodFields } from "../period-fields/period-fields";

/**
 * 帯の中に常設する期間の絞り込み。
 *
 * @remarks
 * 一覧が隣に見えている幅で使う。入力欄は {@link PurchasePeriodFields}、下書きは画面で 1 つのもの
 * （`filter-draft.tsx`）。確定は入力欄の下に置き、足りない理由は確定の隣に出す
 * （[画面要件](../../../../../../docs/spec/route/shop/purchases/page.screen.md#filtering)）。
 *
 * **反映を待っている間も入力欄を押せるままにし**、支援技術へは `aria-busy` で伝える。出す幅の
 * 判断は持たない。
 *
 * @see Storybook `Features/Purchases/History/PeriodBar`
 */
export function PurchasePeriodBar() {
  const { draft, applied, pending, change, apply } = usePurchaseFilterDraft();
  const hintId = useId();
  const missing = describeMissing(draft);

  const submit = useCallback(
    (event: SyntheticEvent<HTMLFormElement>) => {
      event.preventDefault();
      apply();
    },
    [apply],
  );

  return (
    <form
      aria-busy={pending}
      aria-label="購入履歴の絞り込み"
      className="flex flex-col gap-3"
      onSubmit={submit}
    >
      <PurchasePeriodFields draft={draft} onChange={change} />
      <div className="flex flex-wrap items-center gap-3">
        <Button
          aria-describedby={missing === null ? undefined : hintId}
          disabled={applied === null}
          type="submit"
        >
          絞り込む
        </Button>
        {missing === null ? null : (
          <p className="text-muted-foreground text-sm" id={hintId}>
            {missing}
          </p>
        )}
      </div>
    </form>
  );
}
