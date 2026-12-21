import { z } from "zod";

import { IDEMPOTENCY_KEY_FIELD } from "@/model/idempotency-key";

import { CLAIM_CODE_FIELD } from "./form-names";
import { EMPTY_CODE_MESSAGE } from "./form-state";

/** 受け取りの内容を解いた結果。読めなかった項目は、そのまま項目の文言になる。 */
export type ClaimCouponFormResult =
  | { readonly ok: true; readonly code: string; readonly idempotencyKey: string }
  | { readonly ok: false; readonly reason: "unreadable" }
  | { readonly ok: false; readonly reason: "field"; readonly codeError: string };

/**
 * 受け取りの内容を、契約が受け付ける形へ解く。
 *
 * @remarks
 * コードは書き換えずに渡す。空白だけの入力は空として止め、長さと形式は確かめない（仕様 Submission）。
 *
 * @param formData - 受け取り欄から届いたフォームの内容。
 * @returns 解いた結果。成功ならコードと冪等キー。失敗なら、読めない送信は `reason: "unreadable"`、
 * コード欄の誤りは `reason: "field"` と `codeError`。
 */
export function parseClaimCouponForm(formData: FormData): ClaimCouponFormResult {
  const code = z.string().safeParse(formData.get(CLAIM_CODE_FIELD));
  const idempotencyKey = z.uuid().safeParse(formData.get(IDEMPOTENCY_KEY_FIELD));

  if (!idempotencyKey.success) {
    return { ok: false, reason: "unreadable" };
  }

  if (!code.success || code.data.trim() === "") {
    return { ok: false, reason: "field", codeError: EMPTY_CODE_MESSAGE };
  }

  return { ok: true, code: code.data, idempotencyKey: idempotencyKey.data };
}
