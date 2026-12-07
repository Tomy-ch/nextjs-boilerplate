import type { CouponBulkIssueDraft } from "@/model/coupon/coupon-bulk-issue";
import { type CouponDiscountValues, toCouponDiscount } from "../../coupon-discount";
import { type CouponScopeValues, toCouponScope } from "../../coupon-scope";
import { instantOf, wallClockToInstant } from "../../wall-clock";
import type { BulkIssueField } from "./form-state";

export type BulkIssueOwnValues = { readonly expiresAt: string };

export const EMPTY_BULK_ISSUE_OWN_VALUES: BulkIssueOwnValues = { expiresAt: "" };

/** 入力した壁時計の期限を送信用の瞬間へ確定させる。
 * @param own - 画面で入力した期限
 * @param discount - 値引きの入力
 * @param scope - 対象範囲の入力
 * @returns 期限を瞬間へ変えた送信内容
 */
export function bulkIssueSubmissionOf(
  own: BulkIssueOwnValues,
  discount: CouponDiscountValues,
  scope: CouponScopeValues,
) {
  return {
    own: { expiresAt: wallClockToInstant(own.expiresAt) },
    discount,
    scope,
  };
}

/** 送信内容を一括発行できる条件へ読み、誤りを欄ごとに返す。
 * @param submission - 瞬間へ確定した期限、値引きと対象範囲
 * @returns 発行条件または欄ごとの誤り
 */
export function toBulkIssueDraft(submission: {
  own: BulkIssueOwnValues;
  discount: CouponDiscountValues;
  scope: CouponScopeValues;
}):
  | { readonly ok: true; readonly draft: CouponBulkIssueDraft }
  | { readonly ok: false; readonly errors: Readonly<Partial<Record<BulkIssueField, string>>> } {
  const discount = toCouponDiscount(submission.discount);
  const scope = toCouponScope(submission.scope);
  const expiresAt = instantOf(submission.own.expiresAt);
  const errors: Partial<Record<BulkIssueField, string>> = {
    ...(discount.ok ? {} : discount.errors),
    ...(scope.ok ? {} : scope.errors),
    ...(expiresAt === null ? { expiresAt: "有効期限を入力してください。" } : {}),
  };

  if (!discount.ok || !scope.ok || expiresAt === null) {
    return { ok: false, errors };
  }

  return { ok: true, draft: { discount: discount.discount, scope: scope.scope, expiresAt } };
}
