import type { Cart, CartLine } from "@/model/cart/cart";
import { hasBlockingIssue } from "@/model/cart/issue-notice";
import type { PurchaseOrderLine } from "@/model/purchase/purchase";

/**
 * その明細が値の変わった明細か。買えなくなる事情は持たない。
 *
 * @param line - 判定する明細。
 * @returns 値が変わった明細なら true。
 */
function hasPriceChange(line: CartLine): boolean {
  return line.issues.length > 0 && !hasBlockingIssue(line);
}

/**
 * カートのうち、この購入に載せる明細を取り出す。
 *
 * @remarks
 * **買えない事情のある明細だけを外します。** 値が変わっただけの明細は載せ、確かめは確定の前に
 * 画面が行います（[機能要件](../../../docs/spec/route/shop/checkout/page.function.md#line-items-included-in-the-purchase)）。
 *
 * @param cart - 対象のカート。
 * @returns この購入に載せる明細。
 */
export function orderLinesOf(cart: Cart): readonly PurchaseOrderLine[] {
  return cart.lines
    .filter((line) => !hasBlockingIssue(line))
    .map(({ productId, quantity }) => ({ productId, quantity }));
}

/**
 * この購入に載らない明細があるか。
 *
 * @remarks
 * 何件外れたかは数えません。外れた明細はそれぞれ理由とともに画面へ出るため、数だけを別に
 * 持つと同じことを 2 通りで言うことになります。
 *
 * @param cart - 対象のカート。
 * @returns 載らない明細が 1 件でもあれば true。
 */
export function hasExcludedLines(cart: Cart): boolean {
  return cart.lines.some(hasBlockingIssue);
}

/**
 * 値の変わった明細があるか。
 *
 * @remarks
 * **確定の前に確かめる根拠になります。**
 *
 * 上がったか下がったかで分けません。どちらも「見ていた金額と違う」ことに変わりはなく、確かめる
 * かどうかの判断は同じです。
 *
 * @param cart - 対象のカート。
 * @returns 値の変わった明細が 1 件でもあれば true。
 */
export function hasPriceChangedLines(cart: Cart): boolean {
  return cart.lines.some(hasPriceChange);
}

/**
 * 値の変わった明細の名前。
 *
 * @remarks
 * 確認の文面に並べます。どの商品の話かが判らなければ、進めてよいかを判断できません。名前を
 * 引けない明細は買えない事情も持つため、ここには現れません。
 *
 * @param cart - 対象のカート。
 * @returns 値の変わった明細の名前。
 */
export function priceChangedNames(cart: Cart): readonly string[] {
  return cart.lines
    .filter(hasPriceChange)
    .map((line) => line.name)
    .filter((name): name is string => name !== null);
}

/**
 * 値が変わったことを承知した明細。
 *
 * @remarks
 * 承知は**その明細を今の数量で設定し直す**ことでバックエンドへ伝わります
 * （[機能要件](../../../docs/spec/route/shop/checkout/page.function.md#line-items-included-in-the-purchase)）。
 *
 * @param cart - 対象のカート。
 * @returns 値が変わったことを承知した明細。
 */
export function priceChangedLines(cart: Cart): readonly PurchaseOrderLine[] {
  return cart.lines
    .filter(hasPriceChange)
    .map(({ productId, quantity }) => ({ productId, quantity }));
}
