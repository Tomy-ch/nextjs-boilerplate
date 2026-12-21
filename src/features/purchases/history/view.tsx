import type { ReactNode } from "react";
import { withScreenSpan } from "@/observability/render-span";
import { PurchaseFilterDraftProvider } from "./filter-draft";
import type { PeriodSelection } from "./period";
import { PurchasePeriodBar } from "./ui/period-bar/period-bar";
import { PurchasePeriodSheet } from "./ui/period-sheet/period-sheet";

/** `PurchaseHistoryView` の props。 */
export type PurchaseHistoryViewProps = {
  /** いま効いている期間。 */
  period: PeriodSelection;
  /** 一覧本体。取得の仕方で差し替えられるよう外から受け取る。 */
  children: ReactNode;
};

/**
 * 取得を持たず、期間が変わったときに取り直す範囲を区切る購入履歴の器。
 *
 * @remarks
 * 絞り込みの操作はこの外側にあり、一覧が取り直されても待機表示に落ちない。**入力欄を 2 つ置き、
 * CSS の段で出し分ける**（JS の幅判定では hydration の前後で配置が動く。
 * [画面要件](../../../../docs/spec/route/shop/purchases/page.screen.md#responsive-layout)）。`FilterBar` は
 * 使わない（理由は README 参照）。
 *
 * overlay を開く操作は本文の段組みの外へ出す。viewport の下端に固定されていて本文の高さを
 * 持たないため、段の中に置くと**中身の無い段の分だけ余白が空く**。
 */
export const PurchaseHistoryView = withScreenSpan(
  "features/purchases/history/view",
  ({ period, children }: PurchaseHistoryViewProps) => {
    return (
      <PurchaseFilterDraftProvider period={period}>
        <div className="flex flex-col gap-6 pb-24 lg:pb-0">
          <div className="hidden lg:block">
            <PurchasePeriodBar />
          </div>
          {children}
        </div>
        <div className="lg:hidden">
          <PurchasePeriodSheet period={period} />
        </div>
      </PurchaseFilterDraftProvider>
    );
  },
);
