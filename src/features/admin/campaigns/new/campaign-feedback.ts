import type { CreateCampaignState } from "./form-state";

/**
 * 結果が返ったときに確認を閉じるか。
 *
 * @remarks
 * 欄の誤りが返ったときに閉じます。直す欄は確認の外にあり、開いたままでは欄に手が届きません。
 * 全体の文言だけの失敗は確認の中に出し、押した場所から目を離させません。成立したときは一覧へ
 * 移るため、ここには来ません。
 *
 * @param state - 返った結果
 * @returns 閉じるなら true
 */
export function closesConfirmation(state: CreateCampaignState): boolean {
  return state.status === "error" && Object.keys(state.fieldErrors ?? {}).length > 0;
}
