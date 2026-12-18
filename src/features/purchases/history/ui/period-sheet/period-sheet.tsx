"use client";

import { useCallback, useState } from "react";

import { Button } from "@/components/design-system/action/button/button";
import { BUTTON_VARIANT } from "@/components/design-system/action/button/button.definition";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/design-system/overlay/sheet/sheet";
import { FilterIcon } from "@/components/icon";
import { ActionBar } from "@/components/patterns/action-bar/action-bar";
import { ACTION_BAR_POSITION } from "@/components/patterns/action-bar/action-bar.definition";

import { usePurchaseFilterDraft } from "../../filter-draft";
import {
  ALL_PERIOD,
  describePeriod,
  type PeriodSelection,
  toPurchaseHistoryHref,
} from "../../period";
import { describeMissing } from "../../period-draft";
import { PurchasePeriodFields } from "../period-fields/period-fields";

/** 期間を持たない一覧の URL。全期間へ戻したときの行き先。 */
const ALL_PERIOD_HREF = toPurchaseHistoryHref(ALL_PERIOD);

/** `PurchasePeriodSheet` の props。 */
export type PurchasePeriodSheetProps = {
  /** いま一覧に効いている期間。開く操作の文言に出すために受け取る。 */
  period: PeriodSelection;
};

/**
 * 帯を常設できない幅での期間の絞り込み。overlay の中で期間を組み、まとめて確定する。
 *
 * @remarks
 * overlay の中で期間を組み、確定した期間が一覧へ届いたときに閉じる（確定では閉じない。
 * [use-overlay-history](../../../../../components/design-system/overlay/use-overlay-history.ts)）。
 * 履歴は積まずに差し替え、開くときに下書きを捨てない
 * （[画面要件](../../../../../../docs/spec/route/shop/purchases/page.screen.md#responsive-layout)）。待っている
 * 間は `aria-busy` で支援技術へ伝える。
 *
 * @see Storybook `Features/Purchases/History/PeriodSheet`
 */
export function PurchasePeriodSheet({ period }: PurchasePeriodSheetProps) {
  const [open, setOpen] = useState(false);
  const {
    draft,
    applied: draftPeriod,
    pending,
    change,
    applyInPlace,
    reset,
  } = usePurchaseFilterDraft();
  const applied = describePeriod(period);
  const missing = describeMissing(draft);
  const appliedHref = toPurchaseHistoryHref(period);
  const draftHref = draftPeriod === null ? null : toPurchaseHistoryHref(draftPeriod);
  const [knownHref, setKnownHref] = useState(appliedHref);

  // 一覧に効いている期間が変わったら閉じる。確定で閉じるのではなく、確定した結果が届いたことで
  // 閉じる。
  if (knownHref !== appliedHref) {
    setKnownHref(appliedHref);
    setOpen(false);
  }

  const confirm = useCallback(() => {
    // 期間が変わらないなら届くものが無いので、その場で閉じる。
    if (draftHref === appliedHref) {
      setOpen(false);

      return;
    }

    applyInPlace();
  }, [appliedHref, applyInPlace, draftHref]);

  const clear = useCallback(() => {
    reset();

    // 既に全期間なら URL が変わらず、届く変化が無いので、その場で閉じる。
    if (appliedHref === ALL_PERIOD_HREF) {
      setOpen(false);
    }
  }, [appliedHref, reset]);

  return (
    <Sheet onOpenChange={setOpen} open={open}>
      <ActionBar position={ACTION_BAR_POSITION.FIXED}>
        <SheetTrigger asChild>
          <Button className="w-full" variant={BUTTON_VARIANT.OUTLINE}>
            <FilterIcon aria-hidden="true" />
            {applied === null ? "期間で絞り込む" : `期間: ${applied}`}
          </Button>
        </SheetTrigger>
      </ActionBar>
      <SheetContent aria-busy={pending} className="flex flex-col" side="bottom">
        <SheetHeader>
          <SheetTitle>期間で絞り込む</SheetTitle>
          <SheetDescription>期間を選んでから、下の操作で一覧に反映します。</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-4">
          <PurchasePeriodFields draft={draft} onChange={change} />
          {missing === null ? null : (
            <p className="pt-3 text-muted-foreground text-sm">{missing}</p>
          )}
        </div>
        <SheetFooter>
          <Button disabled={draftPeriod === null} onClick={confirm} type="button">
            この期間で見る
          </Button>
          <Button
            disabled={period.kind === "all" && draft.kind === "all"}
            onClick={clear}
            type="button"
            variant={BUTTON_VARIANT.OUTLINE}
          >
            全期間に戻す
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
