import { z } from "zod";

import { INQUIRY_BODY_MAX_LENGTH } from "@/adapters/client/api/inquiry-limits";
import { IDEMPOTENCY_KEY_FIELD } from "@/model/idempotency-key";
import { type InquiryId, toInquiryId } from "@/model/inquiry/inquiry";

import { REPLY_BODY_FIELD, REPLY_INQUIRY_ID_FIELD } from "./form-names";
import { REPLY_EMPTY_MESSAGE } from "./form-state";

/** 送信の内容を解いた結果。 */
export type AdminInquiryReplyFormResult =
  | {
      readonly ok: true;
      readonly inquiryId: InquiryId;
      readonly body: string;
      readonly idempotencyKey: string;
    }
  | { readonly ok: false; readonly reason: "unreadable" }
  | { readonly ok: false; readonly reason: "field"; readonly bodyError: string };

const TOO_LONG_MESSAGE = `本文は ${INQUIRY_BODY_MAX_LENGTH} 文字以内で入力してください。`;

/**
 * 送信された回答を、契約が受け付ける形へ解く。
 *
 * @remarks
 * **回答先は画面が載せたものを使います。** サーバ側では決められません（同 feature の
 * [README](./README.md)）。
 *
 * 前後の空白と長さの扱いは利用者側の送信と同じです。同じ契約の同じ項目を、役割ごとに違う
 * 規則で受けないためです。
 *
 * @param formData - 送信された form data。
 * @returns 解けた回答、または検証エラー。
 */
export function parseAdminInquiryReplyForm(formData: FormData): AdminInquiryReplyFormResult {
  const body = z.string().safeParse(formData.get(REPLY_BODY_FIELD));
  const idempotencyKey = z.uuid().safeParse(formData.get(IDEMPOTENCY_KEY_FIELD));
  const inquiryId = z.uuid().safeParse(formData.get(REPLY_INQUIRY_ID_FIELD));

  if (!idempotencyKey.success || !inquiryId.success) {
    return { ok: false, reason: "unreadable" };
  }

  const trimmed = body.success ? body.data.trim() : "";

  if (trimmed === "") {
    return { ok: false, reason: "field", bodyError: REPLY_EMPTY_MESSAGE };
  }

  if ([...trimmed].length > INQUIRY_BODY_MAX_LENGTH) {
    return { ok: false, reason: "field", bodyError: TOO_LONG_MESSAGE };
  }

  return {
    ok: true,
    inquiryId: toInquiryId(inquiryId.data),
    body: trimmed,
    idempotencyKey: idempotencyKey.data,
  };
}
