import { getMyPurchases } from "@/adapters/server/api/purchases";

import { type PeriodSelection, toPurchaseHistoryHref, toPurchaseWindow } from "./period";
import { PURCHASE_PAGE_SIZE } from "./query";
import { PurchaseHistoryEmpty } from "./ui/empty/empty";
import { PurchaseInfiniteList } from "./ui/infinite-list/infinite-list";

/** `PurchaseHistoryResults` の props。 */
export type PurchaseHistoryResultsProps = {
  /** いま効いている期間。 */
  period: PeriodSelection;
};

/**
 * 期間に一致する購入履歴。
 *
 * @remarks
 * 期間が変わったときに取り直す範囲。条件はそのまま契約へ渡し（取得済みのページに掛けない）、
 * 区間はここで 1 度だけ解いて続きの取得へ同じものを渡す
 * （[機能要件](../../../../docs/spec/route/shop/purchases/page.function.md#pagination)）。0 件のときの
 * 言い方は期間で変える。
 */
export async function PurchaseHistoryResults({ period }: PurchaseHistoryResultsProps) {
  const window = toPurchaseWindow(period, new Date());
  const first = await getMyPurchases({
    first: PURCHASE_PAGE_SIZE,
    includeOtherUsers: false,
    // 区間の `after` を展開で載せない。契約の `after` はページ送りのカーソルで、名前だけが同じ。
    orderedAfter: window.after,
    orderedBefore: window.before,
  });

  if (first.items.length === 0) {
    return period.kind === "all" ? (
      <PurchaseHistoryEmpty reason="none" />
    ) : (
      <PurchaseHistoryEmpty reason="filtered" resetHref={toPurchaseHistoryHref({ kind: "all" })} />
    );
  }

  return (
    <PurchaseInfiniteList
      initial={first}
      // 取り直した結果で積み上げを捨てるための鍵。読み進めた分は island の state にあり、
      // props が変わっても入れ替わらない。
      key={JSON.stringify(first.items)}
      pageSize={PURCHASE_PAGE_SIZE}
      window={window}
    />
  );
}
