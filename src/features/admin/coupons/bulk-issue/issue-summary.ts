import type { CouponDiscountValues } from "../../coupon-discount";
import type { CouponScopeValues } from "../../coupon-scope";
import {
  couponFieldsOf,
  discountDetail,
  readableWallClock,
  scopeDetail,
} from "../../coupon-summary";
import { BULK_ISSUE_FORM_NAMES } from "./form-state";
import { type BulkIssueOwnValues, bulkIssueSubmissionOf } from "./issue-rules";

export type BulkIssueConfirmation = {
  readonly fields: readonly (readonly [name: string, value: string])[];
  readonly summary: readonly { readonly term: string; readonly detail: string }[];
};

/** 確認で送る値と読み上げる内容を、同じ入力から組み立てる。
 * @param own - 画面で入力した期限
 * @param discount - 値引きの入力
 * @param scope - 対象範囲の入力
 * @param categoryName - 選んだカテゴリの表示名
 * @returns hidden 欄と確認で復唱する行
 */
export function bulkIssueConfirmationOf(
  own: BulkIssueOwnValues,
  discount: CouponDiscountValues,
  scope: CouponScopeValues,
  categoryName: string,
): BulkIssueConfirmation {
  const submission = bulkIssueSubmissionOf(own, discount, scope);

  return {
    fields: [
      [BULK_ISSUE_FORM_NAMES.expiresAt, submission.own.expiresAt],
      ...couponFieldsOf(discount, scope),
    ],
    summary: [
      { term: "値引き", detail: discountDetail(discount) },
      { term: "値引きの対象", detail: scopeDetail(scope, categoryName) },
      { term: "入力した有効期限（端末の時間帯）", detail: readableWallClock(own.expiresAt) },
    ],
  };
}
