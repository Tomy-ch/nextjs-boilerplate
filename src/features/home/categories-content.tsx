import { getProductCategories } from "@/adapters/server/api/product-masters";
import { withScreenSpan } from "@/observability/render-span";
import { CategoryLinks } from "./ui/category-links/category-links";

/**
 * 分類の導線。プリレンダリングで取得し、静的な外枠に含める。
 *
 * @remarks
 * `Suspense` の外に置きます。
 *
 * **失敗をこの節の中で畳みません。** 読めなければ組み立てを落とし、配らない側へ倒します（この扱いが成り立つ条件は
 * [README](./README.md#operations)と [`/` の仕様書](../../../docs/spec/route/shop/page.function.md)）。
 */
export const HomeCategoriesContent = withScreenSpan(
  "features/home/categories-content",
  async () => {
    return <CategoryLinks categories={await getProductCategories()} />;
  },
);
