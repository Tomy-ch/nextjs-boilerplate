"use client";

import { useProductFilterDraft } from "../../filter-draft";
import type { FilterOption } from "../../query";
import { ProductFilterFields } from "../filter-fields/filter-fields";

/** `ProductFilterSidebar` の props。 */
export type ProductFilterSidebarProps = {
  /** 選べる分類。 */
  categories: readonly FilterOption[];
  /** 一度に選べる分類の数。 */
  categoryLimit: number;
};

/**
 * 脇に常設する絞り込み。選んだ時点で一覧へ反映する。
 *
 * @remarks
 * 入力欄は {@link ProductFilterFields} が持ち、ここは下書きをつなぐだけです。確定の操作は置かず、
 * 選んだ時点で反映します。待っている間も入力欄は押せるままにし、支援技術へは `aria-busy` で
 * 伝えます（[画面要件](../../../../../../docs/spec/route/shop/products/page.screen.md#applying-the-conditions)）。
 *
 * 出す幅の判断は持たず、置く側が担います（`docs/rules.md#layout`）。landmark も持ちません。
 * この画面には `FilterBar` が既にあり、入れ子にすると同じ目的の landmark が並びます。
 */
export function ProductFilterSidebar({ categories, categoryLimit }: ProductFilterSidebarProps) {
  "use memo";

  const { draft, pending, commit } = useProductFilterDraft();

  return (
    <div aria-busy={pending}>
      <ProductFilterFields
        categories={categories}
        categoryLimit={categoryLimit}
        draft={draft}
        onChange={commit}
      />
    </div>
  );
}
