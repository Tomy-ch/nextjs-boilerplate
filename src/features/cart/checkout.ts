import type { Cart } from "@/model/cart/cart";

import { isPurchasable } from "@/model/cart/issue-notice";

/**
 * 購入手続きへ進めるか。
 *
 * @remarks
 * 小計に含まれる明細が 1 つでもあれば進めます。**判定をここに 1 つだけ置くのは、進める / 進めないの見せ方が
 * 器ごとに違うためです**。脇の領域では小さなボタン、全画面では理由を添えた大きなボタンになりますが、
 * 進めるかどうかの規則は 1 つです。
 *
 * @param cart - 判定するカート
 * @returns 小計に含まれる明細が 1 つでもあれば true
 */
export function canCheckout(cart: Cart): boolean {
  return cart.lines.some(isPurchasable);
}
