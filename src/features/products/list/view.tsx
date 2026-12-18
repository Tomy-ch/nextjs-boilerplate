import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/components/design-system/action/button/button";
import {
  FilterBar,
  FilterBarActiveFilters,
  FilterBarControls,
  FilterChip,
} from "@/components/patterns/filter-bar/filter-bar";
import { withScreenSpan } from "@/observability/render-span";
import { PRODUCT_LIST_PATH, type ProductListSelection } from "../facade/list-url/list-url";
import { toActiveFilters } from "./active-filters";
import { ProductFilterDraftProvider } from "./filter-draft";
import type { FilterOption } from "./query";
import { ProductFilterSheet } from "./ui/filter-sheet/filter-sheet";
import { ProductFilterSidebar } from "./ui/filter-sidebar/filter-sidebar";
import { ProductKeywordField } from "./ui/keyword-field/keyword-field";
import { ProductSortSelect } from "./ui/sort-select/sort-select";
import {
  ProductStickyAside,
  ProductStickyBar,
  ProductStickyRegion,
} from "./ui/sticky-region/sticky-region";

/** {@link ProductListView} の props。 */
export type ProductListViewProps = {
  /** 選べる分類。 */
  categories: readonly FilterOption[];
  /** 一度に選べる分類の数。 */
  categoryLimit: number;
  /** 並び替えの選択肢。 */
  sortOptions: readonly FilterOption[];
  /** いま効いている条件。 */
  selection: ProductListSelection;
  /** 一覧本体。取得の仕方で差し替えられるよう外から受け取る。 */
  children: ReactNode;
};

/**
 * 取得を持たず、条件が変わったときに取り直す範囲を区切る商品一覧の器。
 *
 * @remarks
 * 検索欄・条件の chip・絞り込みの入力欄はこの外側にあり、一覧が取り直されても待機表示に落ちません。
 * 組み立て中の条件を 1 つに保つ供給でこの部分木を包み、どの操作から確定しても同じ条件が飛びます。
 * 絞り込みの入力欄は 2 つ置き、幅の出し分けは CSS で行います。
 *
 * 各領域の理由は [画面要件](../../../../docs/spec/route/shop/products/page.screen.md) が持ちます。
 *
 * @see Storybook `Page/Products/List`
 */
export const ProductListView = withScreenSpan(
  "features/products/list/view",
  ({ categories, categoryLimit, sortOptions, selection, children }: ProductListViewProps) => {
    const activeFilters = toActiveFilters(categories, selection);

    return (
      <ProductFilterDraftProvider selection={selection}>
        <ProductStickyRegion>
          <div className="space-y-6">
            <ProductStickyBar>
              <FilterBar label="商品の検索と絞り込み">
                <FilterBarControls className="justify-between">
                  <ProductKeywordField selection={selection} />
                  <ProductSortSelect options={sortOptions} selection={selection} />
                </FilterBarControls>
                <div className="flex items-end justify-between gap-4">
                  <FilterBarActiveFilters className="min-w-0 flex-1">
                    {activeFilters.map((filter) => (
                      <FilterChip
                        key={filter.key}
                        label={filter.label}
                        removeHref={filter.removeHref}
                        value={filter.value}
                      />
                    ))}
                  </FilterBarActiveFilters>
                  {activeFilters.length > 1 ? (
                    <Button
                      asChild
                      className="shrink-0"
                      size="sm"
                      variant="ghost"
                    >
                      <Link href={PRODUCT_LIST_PATH}>条件をすべて解除</Link>
                    </Button>
                  ) : null}
                </div>
              </FilterBar>
            </ProductStickyBar>
            <div className="flex gap-8">
              <ProductStickyAside>
                <ProductFilterSidebar categories={categories} categoryLimit={categoryLimit} />
              </ProductStickyAside>
              <div className="min-w-0 flex-1">{children}</div>
            </div>
            <div className="lg:hidden">
              <ProductFilterSheet
                categories={categories}
                categoryLimit={categoryLimit}
                selection={selection}
              />
            </div>
          </div>
        </ProductStickyRegion>
      </ProductFilterDraftProvider>
    );
  },
);
