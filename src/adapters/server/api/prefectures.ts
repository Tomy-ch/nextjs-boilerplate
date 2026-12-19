import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { cache } from "react";
import type { z } from "zod";

import type { Prefecture } from "@/model/user/user";

import { GetPrefecturesResponse } from "../../gen/api/endpoints.zod";
import { getPublicClient } from "../http/public-client";

type WirePrefectures = z.infer<typeof GetPrefecturesResponse>;

/** 都道府県マスタのキャッシュタグ。 */
export const PREFECTURE_MASTERS_TAG = "prefecture-masters";

/**
 * マスタの応答を表示用の型へ写す。
 *
 * @remarks
 * `code` は落とします。並び順を決めるための番号であり、契約が `code` 昇順で返すと定めている
 * ため、受け取った順序がそのまま表示の順序になります。
 *
 * @param wire - 契約の都道府県マスタ応答
 * @returns 表示用の都道府県一覧
 */
function toPrefectures(wire: WirePrefectures): readonly Prefecture[] {
  return wire.map(({ id, name }) => ({ id, name }));
}

/**
 * 都道府県のマスタを取得する。
 *
 * @remarks
 * 寿命と入れ物の性質は `getProductCategories` と同じ。捨てる印だけが別で、
 * {@link PREFECTURE_MASTERS_TAG}。
 *
 * @returns 都道府県マスタ
 */
export const getPrefectures = cache(async (): Promise<readonly Prefecture[]> => {
  "use cache";
  cacheLife("masters");
  cacheTag(PREFECTURE_MASTERS_TAG);

  const prefectures = await getPublicClient().request({
    path: "/v1/prefectures",
    schema: GetPrefecturesResponse,
  });

  return toPrefectures(prefectures);
});
