import { getMyCart } from "@/adapters/server/api/cart";
import { withScreenSpan } from "@/observability/render-span";
import { CartView } from "./view";

/**
 * カートの取得と組み立て。
 *
 * @remarks
 * 取得と失敗の扱いは [spec](../../../docs/spec/route/shop/cart/page.function.md#fetching) が持ちます。
 */
export const CartPageContent = withScreenSpan("features/cart/page-content", async () => {
  return <CartView cart={await getMyCart()} />;
});
