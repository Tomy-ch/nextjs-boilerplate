import { PURCHASE_STATUS } from "@/model/purchase/purchase-status";

/**
 * この画面で本人ができること。
 *
 * @remarks
 * 管理側の遷移（発送・配達完了）は含まない。
 */
export const PURCHASE_TRANSITION = {
  PAY: "pay",
  CANCEL: "cancel",
} as const satisfies Readonly<Record<string, string>>;

/** {@link PURCHASE_TRANSITION} の値。 */
export type PurchaseTransition = (typeof PURCHASE_TRANSITION)[keyof typeof PURCHASE_TRANSITION];

/**
 * ステータスごとにできること。
 *
 * @remarks
 * 契約が `PATCH /v1/purchases/{purchaseCode}/pay` と `.../cancel` に宣言している遷移可能な状態を、
 * ステータスの側から引き直したものです。**並びは画面に出す順**で、進む操作を先に置きます。
 */
const AVAILABLE_TRANSITIONS: Readonly<Record<number, readonly PurchaseTransition[]>> = {
  [PURCHASE_STATUS.UNPROCESSED]: [PURCHASE_TRANSITION.PAY, PURCHASE_TRANSITION.CANCEL],
  [PURCHASE_STATUS.ACCEPTED]: [PURCHASE_TRANSITION.PAY, PURCHASE_TRANSITION.CANCEL],
  [PURCHASE_STATUS.CONFIRMING]: [PURCHASE_TRANSITION.PAY, PURCHASE_TRANSITION.CANCEL],
  [PURCHASE_STATUS.PROCESSING]: [PURCHASE_TRANSITION.CANCEL],
  [PURCHASE_STATUS.PAID]: [PURCHASE_TRANSITION.CANCEL],
};

/**
 * その購入に対して本人がいまできることを、画面に出す順で返す。
 *
 * @remarks
 * 知らない業務キーには何も返さない。
 *
 * 判定の正がバックエンドにあること（送った結果が拒まれる余地）は
 * [機能要件](../../../../docs/spec/route/shop/purchases/[code]/page.function.md#advancing-the-status)。
 *
 * @param statusCode - 判定対象の購入ステータスの業務キー。
 * @returns 画面に出す順に並んだ、いまできる遷移の一覧。
 */
export function availablePurchaseTransitions(statusCode: number): readonly PurchaseTransition[] {
  return AVAILABLE_TRANSITIONS[statusCode] ?? [];
}
