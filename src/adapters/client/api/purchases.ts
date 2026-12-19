import * as z from "zod/mini";

import type { PurchaseHistoryPage } from "@/model/purchase/purchase";

import { request } from "../http/request";

/**
 * BFF が返す履歴 1 ページの形。
 *
 * @remarks
 * 契約から生成したスキーマではなく、`/api/purchases` が組み立てた表示用の形です（[adapters の README](../../README.md#browser-originated-fetch-endpoints)）。
 */
const PurchaseHistoryPagePayload = z.object({
  items: z.array(
    z.object({
      code: z.string(),
      totalAmount: z.int(),
      statusCode: z.int(),
      statusName: z.string(),
      orderedAt: z.coerce.date(),
    }),
  ),
  nextCursor: z.nullable(z.string()),
});

/**
 * 購入履歴の続きを取得する。
 *
 * @param query - URL へ載せる取得条件。カーソルと期間を含める
 * @param signal - 条件が変わった、または画面を離れたときに取得を打ち切る
 * @returns 購入履歴の次ページ
 * @throws 取得できなかった、または応答が形に合わないとき。分類は {@link request} の契約に従う
 */
export async function fetchPurchaseHistoryPage(
  query: URLSearchParams,
  signal?: AbortSignal,
): Promise<PurchaseHistoryPage> {
  return request(`/api/purchases?${query.toString()}`, PurchaseHistoryPagePayload, { signal });
}
