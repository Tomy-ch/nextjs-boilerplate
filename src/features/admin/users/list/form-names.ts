/** 退会の送信が持つ項目の名前。送る側と受け取る側が共有する。 */
export const WITHDRAW_FORM_NAMES = {
  /** 退会させる利用者。 */
  userId: "userId",
  /** 結果の文言に使う呼び名。 */
  userName: "userName",
} as const;
