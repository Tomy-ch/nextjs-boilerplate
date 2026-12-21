import type { MetadataRoute } from "next";
import { cacheLife } from "next/cache"; // sample:line
import { connection } from "next/server";

import { getPublicProductIds } from "@/adapters/server/api/public-products"; // sample:line
import { getSiteConfig } from "@/config/site/site.server";
import { toProductDetailHref } from "@/features/products/facade/detail-url/detail-url"; // sample:line

/**
 * 1 つのサイトマップに載せてよい URL の上限。
 *
 * @remarks
 * Sitemaps protocol の上限です。超えるときの分割の扱いは
 * [README](./README.md#metadata-base-and-per-route-differences) が持ちます。
 */
const SITEMAP_URL_LIMIT = 50_000;

/**
 * 誰でも開ける画面の経路。
 *
 * @remarks
 * 認証の要る画面と、開けても索引させない画面（ログイン・停止画面）は挙げません。
 * サイトマップは「索引してほしいもの」の宣言で、到達できるものの一覧ではありません。
 * `/` はどのサイトにもあるので、題材を破棄しても残します。
 */
const PUBLIC_PATHS: readonly string[] = [
  "/",
  // sample:begin
  "/products",
  "/about",
  "/privacy",
  "/terms",
  // sample:end
];

// sample:begin
/**
 * 公開中の商品すべての経路。
 *
 * @remarks
 * cursor の末尾まで辿った結果を要求をまたいで持ちます（`use cache`）。`cacheLife` は「日に何度か
 * 変わる」商品の一覧に合わせています。cookie を読めないため、主体を名乗らない口を使います
 * （`adapters/server/api/public-products`）。理由は [README](./README.md#metadata-base-and-per-route-differences)。
 *
 * @returns 公開中の商品の詳細経路の一覧。
 */
async function listProductPaths(): Promise<string[]> {
  "use cache";
  cacheLife("hours");

  const paths: string[] = [];
  let after: string | undefined;

  do {
    const page = await getPublicProductIds(after);

    paths.push(...page.items.map((id) => toProductDetailHref(id)));
    after = page.nextCursor ?? undefined;
  } while (after !== undefined && paths.length < SITEMAP_URL_LIMIT);

  return paths;
}

/**
 * 商品の経路。取れなければ空。
 *
 * @remarks
 * 一覧の取得が失敗しても、backend に依らない経路まで一緒に落としません。500 を返すと、
 * クローラは静的な画面の存在まで知れなくなります。失敗の分類と記録は `adapters` の境界が
 * 済ませているので、ここでは記録し直しません。
 *
 * @returns 商品の経路の一覧。取得に失敗すれば空配列。
 */
async function findProductPaths(): Promise<string[]> {
  try {
    return await listProductPaths();
  } catch {
    return [];
  }
}
// sample:end

/**
 * サイトマップ。
 *
 * @remarks
 * **build では組み立てません**（`connection()` を待つ）。理由は
 * [README](./README.md#metadata-base-and-per-route-differences)。
 *
 * `lastModified` / `changeFrequency` / `priority` は付けません。根拠となる情報を持つ経路にのみ付ける方針です
 * （[README](./README.md#metadata-base-and-per-route-differences)）。
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();

  const { publicOrigin } = getSiteConfig();
  // sample:replace-begin
  const paths = [...PUBLIC_PATHS, ...(await findProductPaths())];
  // sample:replace-with
  // = const paths = [...PUBLIC_PATHS];
  // sample:replace-end

  return paths.slice(0, SITEMAP_URL_LIMIT).map((path) => ({ url: `${publicOrigin}${path}` }));
}
