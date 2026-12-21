import { notFound } from "next/navigation";

import { readReferenceAmount } from "@/adapters/server/api/exchange-rates";
import { getMyPurchase } from "@/adapters/server/api/purchases";
import { findAppError } from "@/errors/app-error";
import { ErrorKind } from "@/errors/error-kind";
import type { Purchase } from "@/model/purchase/purchase";
import { withScreenSpan } from "@/observability/render-span";
import { PurchaseDetailView } from "./view";

/** `PurchaseDetailPageContent` の props。 */
export type PurchaseDetailPageContentProps = {
  /** route が受け取った購入コード。利用者へ注文番号として見せている値。 */
  purchaseCode: string;
};

/**
 * 購入を取得し、`not-found` だけを Next の境界へ渡す。
 *
 * @remarks
 * 他人の購入と存在しない購入は区別されず `not-found` になる
 * （[機能要件](<../../../../docs/spec/route/shop/purchases/[code]/page.function.md#actor-and-ownership>)）。
 *
 * try の範囲は取得だけです。描画中の例外はここでは捕まらないため、捕まるように見える形にしません。
 *
 * @param purchaseCode - route が受け取った購入コード。
 * @returns 取得した購入。
 */
async function loadPurchase(purchaseCode: string): Promise<Purchase> {
  try {
    return await getMyPurchase(purchaseCode);
  } catch (error) {
    if (findAppError(error)?.kind === ErrorKind.NOT_FOUND) {
      notFound();
    }

    throw error;
  }
}

/**
 * 購入詳細の取得と組み立て。
 *
 * @remarks
 * 購入を取ってから換算額を引く。並行にしない
 * （[機能要件](<../../../../docs/spec/route/shop/purchases/[code]/page.function.md#fetching>)）。
 * 換算額の取得失敗は {@link readReferenceAmount} が吸収する。
 */
export const PurchaseDetailPageContent = withScreenSpan(
  "features/purchases/detail/page-content",
  async ({ purchaseCode }: PurchaseDetailPageContentProps) => {
    const purchase = await loadPurchase(purchaseCode);
    const reference = await readReferenceAmount(purchase.totalAmount);

    return <PurchaseDetailView purchase={purchase} reference={reference} />;
  },
);
