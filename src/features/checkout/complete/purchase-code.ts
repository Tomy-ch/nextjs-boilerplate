import { PurchaseCode } from "@/adapters/server/api/purchases";
import type { RawSearchParams } from "@/model/search-params";
import { singleValue } from "@/model/search-params";

import { PURCHASE_PARAM } from "../paths";

const purchaseCodeSchema = singleValue(PurchaseCode);

/**
 * 完了画面が見せる購入を、検索条件から読む。
 *
 * @remarks
 * 契約が受け付ける形まで確かめます。手で書き換えられる値のためです
 * （[機能要件](../../../../docs/spec/route/shop/checkout/complete/page.function.md#the-url-points-to-the-purchase-shown)）。**照らす形は adapters が公開するものを
 * 使い、ここで書き直しません。**
 *
 * 同じ条件が繰り返されていたら読みません。どれを指しているのかを決める根拠が無く、先頭を採るのは
 * 推測になります。
 *
 * @param searchParams - route が受け取った検索条件。
 * @returns 指している購入が読み取れなければ null
 */
export function readPurchaseCode(searchParams: RawSearchParams): string | null {
  const parsed = purchaseCodeSchema.safeParse(searchParams[PURCHASE_PARAM]);

  return parsed.success ? parsed.data : null;
}
