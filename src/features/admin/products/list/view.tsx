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
import { ADMIN_PRODUCT_LIST_PATH, ADMIN_PRODUCT_NEW_PATH } from "../../paths";
import { toAdminActiveFilters } from "./active-filters";
import type { AdminProductFilterOption } from "./filter-option";
import type { AdminProductListConditions } from "./query";
import { AdminProductDiscontinuedSelect } from "./ui/discontinued-select/discontinued-select";
import { AdminProductFilterSelect } from "./ui/filter-select/filter-select";
import { AdminProductFilterSheet } from "./ui/filter-sheet/filter-sheet";
import { AdminProductKeywordField } from "./ui/keyword-field/keyword-field";

/** `AdminProductListView` の props。 */
export type AdminProductListViewProps = {
  /** いま効いている絞り込み。 */
  conditions: AdminProductListConditions;
  /** 選べる分類。「すべて」は含まない。 */
  categoryOptions: readonly AdminProductFilterOption[];
  /** 選べる状態。「すべて」は含まない。 */
  statusOptions: readonly AdminProductFilterOption[];
  /** 一覧本体。取得の仕方で差し替えられるよう外から受け取る。 */
  children: ReactNode;
};

/**
 * 取得を持たず、絞り込みの器と一覧の置き場所だけを組む管理側の商品一覧。
 *
 * @remarks
 * 一覧本体は `children` として受け取り、取り直す範囲は `AdminProductListResults` が持ちます。
 *
 * **選択欄を 2 つ置き、CSS の段で出し分けます。** JS の幅判定にすると hydration の前後で配置が
 * 動くため、段の境界はこの画面では決めません。
 *
 * 効いている条件の chip、すべてを解除する操作の位置、検索欄と作成への導線の置き場所の理由は
 * [画面要件](../../../../../docs/spec/route/admin/products/page.screen.md)
 * （What It Shows / What Changes with Width / Conditions in Effect）。
 *
 * @param props - {@link AdminProductListViewProps} を受け取る。
 */
export const AdminProductListView = withScreenSpan(
  "features/admin/products/list/view",
  ({ conditions, categoryOptions, statusOptions, children }: AdminProductListViewProps) => {
    const activeFilters = toAdminActiveFilters(conditions, categoryOptions, statusOptions);

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <FilterBar className="min-w-0 flex-1" label="商品の検索と絞り込み">
            <FilterBarControls>
              <AdminProductKeywordField conditions={conditions} />
              <div className="hidden flex-wrap items-center gap-2 md:flex">
                <AdminProductFilterSelect
                  conditions={conditions}
                  field="categoryCodes"
                  label="分類"
                  options={categoryOptions}
                />
                <AdminProductFilterSelect
                  conditions={conditions}
                  field="statusCodes"
                  label="状態"
                  options={statusOptions}
                />
                <AdminProductDiscontinuedSelect conditions={conditions} />
              </div>
            </FilterBarControls>
            {activeFilters.length === 0 ? null : (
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
                  <Button asChild className="shrink-0" size="sm" variant="ghost">
                    <Link href={ADMIN_PRODUCT_LIST_PATH}>条件をすべて解除</Link>
                  </Button>
                ) : null}
              </div>
            )}
          </FilterBar>
          <Button asChild className="shrink-0">
            <Link href={ADMIN_PRODUCT_NEW_PATH}>商品を作成</Link>
          </Button>
        </div>
        {children}
        <div className="md:hidden">
          <AdminProductFilterSheet
            categoryOptions={categoryOptions}
            conditions={conditions}
            statusOptions={statusOptions}
          />
        </div>
      </div>
    );
  },
);
