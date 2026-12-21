"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";

import { Button } from "@/components/design-system/action/button/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/design-system/overlay/sheet/sheet";
import { ActionBar } from "@/components/patterns/action-bar/action-bar";
import { ACTION_BAR_POSITION } from "@/components/patterns/action-bar/action-bar.definition";
import { FilterBarTrigger } from "@/components/patterns/filter-bar/filter-bar";

import type { AdminProductFilterOption } from "../../filter-option";
import {
  type AdminProductListConditions,
  type DiscontinuedFilter,
  toConditionHref,
} from "../../query";
import { AdminProductDiscontinuedControl } from "../discontinued-control/discontinued-control";
import { AdminProductFilterControl } from "../filter-control/filter-control";

/** `AdminProductFilterSheet` の props。 */
export type AdminProductFilterSheetProps = {
  /** いま効いている条件。 */
  conditions: AdminProductListConditions;
  /** 選べる分類。「すべて」は含まない。 */
  categoryOptions: readonly AdminProductFilterOption[];
  /** 選べる状態。「すべて」は含まない。 */
  statusOptions: readonly AdminProductFilterOption[];
};

/**
 * いま効いている条件の数。選ばれた値 1 つを 1 件と数える。
 *
 * @param conditions - いま効いている条件
 * @returns 選ばれた値の合計件数
 */
function countActive(conditions: AdminProductListConditions): number {
  return (
    conditions.categoryCodes.length +
    conditions.statusCodes.length +
    (conditions.discontinued === null ? 0 : 1)
  );
}

/**
 * 表を畳めない幅での絞り込み。overlay の中で条件を組み、まとめて確定する。
 *
 * @remarks
 * **開くたびに、いま効いている条件から組み直します。** 下書きは閉じれば残しません。
 *
 * まとめて確定すること、開く操作を下端へ固定すること、検索語を入れないことの理由は
 * [画面要件](../../../../../../../docs/spec/route/admin/products/page.screen.md)（What Changes with Width）。
 *
 * @param props - {@link AdminProductFilterSheetProps} を受け取る。
 *
 * @see Storybook `Features/Admin/Products/List/FilterSheet`
 */
export function AdminProductFilterSheet({
  conditions,
  categoryOptions,
  statusOptions,
}: AdminProductFilterSheetProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(conditions);

  const show = useCallback(
    (next: boolean) => {
      setOpen(next);

      if (next) {
        setDraft(conditions);
      }
    },
    [conditions],
  );

  const selectCategory = useCallback((categoryCodes: readonly string[]) => {
    setDraft((current) => ({ ...current, categoryCodes }));
  }, []);

  const selectStatus = useCallback((statusCodes: readonly string[]) => {
    setDraft((current) => ({ ...current, statusCodes }));
  }, []);

  const selectDiscontinued = useCallback((discontinued: DiscontinuedFilter) => {
    setDraft((current) => ({ ...current, discontinued }));
  }, []);

  const confirm = useCallback(() => {
    setOpen(false);
    router.push(toConditionHref(draft));
  }, [draft, router]);

  const clear = useCallback(() => {
    setDraft((current) => ({ ...current, categoryCodes: [], statusCodes: [], discontinued: null }));
  }, []);

  return (
    <Sheet onOpenChange={show} open={open}>
      <ActionBar position={ACTION_BAR_POSITION.FIXED}>
        <SheetTrigger asChild>
          <FilterBarTrigger className="w-full" count={countActive(conditions)} />
        </SheetTrigger>
      </ActionBar>
      <SheetContent className="flex flex-col" side="bottom">
        <SheetHeader>
          <SheetTitle>絞り込み</SheetTitle>
          <SheetDescription>条件を選んでから、下の操作で一覧に反映します。</SheetDescription>
        </SheetHeader>
        {/* 上下の余白は focus outline のはみ出し分（offset 2px + 線 2px）。送り領域は余白ゼロだと
            その 4px を切り落とす。 */}
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-1">
          <AdminProductFilterControl
            className="justify-between"
            label="分類"
            onSelect={selectCategory}
            options={categoryOptions}
            value={draft.categoryCodes}
          />
          <AdminProductFilterControl
            className="justify-between"
            label="状態"
            onSelect={selectStatus}
            options={statusOptions}
            value={draft.statusCodes}
          />
          <AdminProductDiscontinuedControl
            className="justify-between"
            onSelect={selectDiscontinued}
            value={draft.discontinued}
          />
        </div>
        <SheetFooter>
          <Button onClick={confirm} type="button">
            この条件で見る
          </Button>
          <Button onClick={clear} type="button" variant="outline">
            条件をすべて外す
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
