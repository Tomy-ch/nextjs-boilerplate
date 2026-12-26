import type { ActionState } from "@/model/action-state";
import type { COUPON_ID_FIELD } from "./form-fields";

/** 確定の結果が名指しし得る項目。 */
type PlaceOrderField = typeof COUPON_ID_FIELD;

/**
 * 購入確定の結果。
 *
 * @remarks
 * 成功値を持ちません。成立したら完了画面へ送るため、成功した状態がこの画面に現れることが
 * ありません。ここに現れるのは失敗だけです。
 */
export type PlaceOrderFormState = ActionState<void, PlaceOrderField>;

/**
 * 結果が分からないまま送り直した確定が、409 で拒まれたときの文言。
 *
 * @remarks
 * 画面を開き直すことも、購入履歴に無ければ買い直すことも勧めません。開き直すと新しい鍵になり、
 * 処理中の注文は履歴に出ないため、どちらも二重の購入になり得ます。
 */
export const PLACE_ORDER_RESEND_CONFLICT_MESSAGE =
  "前回の注文がまだ処理中か、確定するあいだに在庫か価格が変わりました。しばらくしてから、この画面のままもう一度確定してください。成立した注文は購入履歴で確かめられます。";
