import type { ActionState } from "@/model/action-state";

import type { REPLY_BODY_FIELD } from "./form-names";

/**
 * 回答の送信が画面へ返す結果。
 *
 * @remarks
 * 成功しても返す値はありません。送った 1 通は取り直した正本に現れます。
 */
export type AdminInquiryReplyState = ActionState<void, typeof REPLY_BODY_FIELD>;

/**
 * 回答の送信先。
 *
 * @remarks
 * **この画面は送信先を自分で決めません。** route が渡します。理由は同 feature の
 * [README](./README.md)（Action Return Contract）。
 */
export type AdminInquiryReplyAction = (
  state: AdminInquiryReplyState,
  formData: FormData,
) => Promise<AdminInquiryReplyState>;

/** 本文が空のまま送ろうとしたときの文言。回答欄と Server Action が同じ文言を出す。 */
export const REPLY_EMPTY_MESSAGE = "本文を入力してください。";

/** 送信された内容を解けなかったときの文言。 */
export const REPLY_MALFORMED_MESSAGE =
  "送信を受け付けられませんでした。画面を読み込み直してください。";
