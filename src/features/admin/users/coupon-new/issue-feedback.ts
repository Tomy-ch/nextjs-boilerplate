import type { IssueCouponState } from "./form-state";

/**
 * 送信の結果、宛先の利用者を失ったかを返す。
 *
 * @param state - 発行の結果
 * @returns 宛先を失っていれば true。フォームを退会済みの面へ差し替える合図
 */
export function recipientLostIn(state: IssueCouponState): boolean {
  return state.status === "error" && state.fieldErrors?.userId !== undefined;
}
