"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { claimCampaignCoupon } from "@/adapters/server/api/campaigns";
import { findAppError } from "@/errors/app-error";
import { ErrorKind } from "@/errors/error-kind";
import { loginPath } from "@/features/auth/facade/paths";
import {
  actionStateFromError,
  failedActionState,
  succeededActionState,
} from "@/model/action-state";

import { COUPONS_PATH } from "./facade/paths/paths";
import { CLAIM_CODE_FIELD } from "./form-names";
import type { ClaimCouponFormState } from "./form-state";
import { parseClaimCouponForm } from "./parse-claim-form";

/** 送信を解けなかったときの文言。入力ではなく読み込み直しへ導く。 */
const MALFORMED_MESSAGE = "受け取りを受け付けられませんでした。画面を読み込み直してください。";

/** 受け取れなかったときの文言。理由を区別しない（仕様 Failures）。 */
const REJECTED_CODE_MESSAGE = "このコードでは受け取れません。コードを確かめてください。";

/** 競合（409）の文言。読み込み直しへは導かず、待ってからの送り直しを促す（仕様 Failures）。 */
const IN_PROGRESS_MESSAGE =
  "受け取りの処理が終わっていません。少し待ってから一覧を確かめ、もう一度お試しください。";

/**
 * キャンペーンコードでクーポンを 1 枚受け取る。
 *
 * @remarks
 * 成立したら一覧を取り直し、同じ画面に留まる。認証が切れていたら、この画面へ戻るログインへ
 * redirect する（仕様 Submission / Failures）。
 *
 * @param _previous - 直前の呼び出しの結果。ここでは参照しない。
 * @param formData - 受け取り欄から届いたフォームの内容。
 * @returns 受け取りの結果。成功時は値を持たず、失敗時は項目ごとの理由を持つ。認証が切れていた
 * 場合は redirect するため戻らない。
 */
export async function claimCouponAction(
  _previous: ClaimCouponFormState,
  formData: FormData,
): Promise<ClaimCouponFormState> {
  const parsed = parseClaimCouponForm(formData);

  if (!parsed.ok) {
    return parsed.reason === "unreadable"
      ? failedActionState({ formError: MALFORMED_MESSAGE })
      : failedActionState({ fieldErrors: { [CLAIM_CODE_FIELD]: [parsed.codeError] } });
  }

  try {
    await claimCampaignCoupon(parsed.code, parsed.idempotencyKey);
  } catch (error) {
    const kind = findAppError(error)?.kind;

    if (kind === ErrorKind.UNAUTHENTICATED) {
      redirect(loginPath(COUPONS_PATH));
    }

    if (kind === ErrorKind.VALIDATION) {
      return failedActionState({
        fieldErrors: { [CLAIM_CODE_FIELD]: [REJECTED_CODE_MESSAGE] },
        kind: ErrorKind.VALIDATION,
      });
    }

    if (kind === ErrorKind.CONFLICT) {
      return failedActionState({ formError: IN_PROGRESS_MESSAGE, kind: ErrorKind.CONFLICT });
    }

    if (kind === ErrorKind.INVALID_ARGUMENT) {
      return failedActionState({ formError: MALFORMED_MESSAGE, kind: ErrorKind.INVALID_ARGUMENT });
    }

    return actionStateFromError(error);
  }

  refresh();

  return succeededActionState(undefined);
}
