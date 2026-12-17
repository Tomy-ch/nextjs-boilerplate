/**
 * 在庫を動かす向き。
 *
 * @remarks
 * 符号を人に書かせず向きで受けます。理由は機能要件
 * （`docs/spec/route/admin/products/[id]/stock/page.function.md#taking-direction-and-quantity-separately`）。
 */
export const STOCK_DIRECTION = {
  /** 在庫を増やす。 */
  REPLENISH: "replenish",
  /** 在庫を減らす。 */
  DEDUCT: "deduct",
} as const;

/** 在庫を動かす向き。 */
export type StockDirection = (typeof STOCK_DIRECTION)[keyof typeof STOCK_DIRECTION];

/** 既定の向き。画面の名前が「補充」である以上、増やす側から始める。 */
export const DEFAULT_STOCK_DIRECTION: StockDirection = STOCK_DIRECTION.REPLENISH;

/** 向きの呼び名。 */
export const STOCK_DIRECTION_LABELS = {
  [STOCK_DIRECTION.REPLENISH]: "補充する",
  [STOCK_DIRECTION.DEDUCT]: "差し引く",
} as const satisfies Readonly<Record<StockDirection, string>>;

/**
 * 外から来た値が向きのどちらかであるかを判定する。
 *
 * @param value - 判定する値。
 * @returns 向きのどちらかであれば `true`。
 */
export function isStockDirection(value: unknown): value is StockDirection {
  return value === STOCK_DIRECTION.REPLENISH || value === STOCK_DIRECTION.DEDUCT;
}

/**
 * 向きと量を、契約が受け取る増減量へ直す。
 *
 * @remarks
 * 契約は符号付きの 1 つの数で受け取ります（`delta`）。向きと量に分かれているのは画面の都合で、
 * 送る直前にここで畳みます。
 *
 * @param direction - 動かす向き。
 * @param quantity - 動かす量。符号を持たない。
 * @returns 契約へ送る、符号付きの増減量。
 */
export function toStockDelta(direction: StockDirection, quantity: number): number {
  return direction === STOCK_DIRECTION.DEDUCT ? -quantity : quantity;
}
