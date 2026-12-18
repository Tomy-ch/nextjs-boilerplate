import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { cache } from "react";
import type { z } from "zod";

import type { ProductCategory, ProductStatus } from "@/model/product/product";
import { toProductCategoryId, toProductStatusId } from "@/model/product/product";

import {
  GetProductCategoriesResponse,
  GetProductStatusesResponse,
} from "../../gen/api/endpoints.zod";
import { getPublicClient } from "../http/public-client";

type WireCategories = z.infer<typeof GetProductCategoriesResponse>;
type WireStatuses = z.infer<typeof GetProductStatusesResponse>;

/** 商品マスタのキャッシュタグ。 */
export const PRODUCT_MASTERS_TAG = "product-masters";

/**
 * マスタの応答を表示用の分類へ写す。
 *
 * @remarks
 * 並び替えの値を持ちません。契約が表示順の昇順で返すと定めているため、受け取った順序がそのまま
 * 表示の順序になります。
 *
 * `code` は残します。分類で絞り込む条件として URL に載るのはこの番号だからです。
 *
 * @param wire - 契約の分類マスタ応答
 * @returns 表示用の分類一覧
 */
function toProductCategories(wire: WireCategories): readonly ProductCategory[] {
  return wire.map(({ id, name, code }) => ({ id: toProductCategoryId(id), name, code }));
}

/**
 * 商品カテゴリのマスタを取得する。
 *
 * @remarks
 * 入れ物の性質は [adapters](../../README.md#use-cache-is-what-persists-across-requests)。
 *
 * マスタの更新はバックエンド側で起きるため、古さの上限を決めるのは profile の時間です。
 * {@link PRODUCT_MASTERS_TAG} は webhook などの無効化口を持つ場合のために置いてあります。
 *
 * @returns 商品カテゴリのマスタ
 */
export const getProductCategories = cache(async (): Promise<readonly ProductCategory[]> => {
  "use cache";
  cacheLife("masters");
  cacheTag(PRODUCT_MASTERS_TAG);

  const categories = await getPublicClient().request({
    path: "/v1/products/categories",
    schema: GetProductCategoriesResponse,
  });

  return toProductCategories(categories);
});

/**
 * マスタの応答を表示用の状態へ写す。
 *
 * @remarks
 * `code` を残す理由は {@link toProductCategories} と同じです。
 *
 * @param wire - 契約のステータスマスタ応答
 * @returns 表示用のステータス一覧
 */
function toProductStatuses(wire: WireStatuses): readonly ProductStatus[] {
  return wire.map(({ id, name, code }) => ({ id: toProductStatusId(id), name, code }));
}

/**
 * 商品ステータスのマスタを取得する。
 *
 * @remarks
 * キャッシュの扱いは {@link getProductCategories} と同じです。
 *
 * @returns 商品ステータスのマスタ
 */
export const getProductStatuses = cache(async (): Promise<readonly ProductStatus[]> => {
  "use cache";
  cacheLife("masters");
  cacheTag(PRODUCT_MASTERS_TAG);

  const statuses = await getPublicClient().request({
    path: "/v1/products/statuses",
    schema: GetProductStatusesResponse,
  });

  return toProductStatuses(statuses);
});
