/**
 * 在庫を動かすフォームが送る項目の名前。
 *
 * @remarks
 * 送る側と受け取る側で綴りを揃えるための宣言。
 */
export const STOCK_FORM_NAMES = {
  /** 対象の商品。 */
  productId: "productId",
  /** 増やすか減らすか。 */
  direction: "direction",
  /** 動かす量。符号を持たない。 */
  quantity: "quantity",
} as const;
