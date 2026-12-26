import type { ActionState } from "@/model/action-state";
import type { CouponBulkIssueResult } from "@/model/coupon/coupon-bulk-issue";
import type { CouponDiscountField } from "../../coupon-discount";
import type { CouponScopeField } from "../../coupon-scope";

export type BulkIssueField = "expiresAt" | CouponDiscountField | CouponScopeField;

export type BulkIssueState = ActionState<CouponBulkIssueResult, BulkIssueField>;

export type BulkIssueAction = (
  state: BulkIssueState,
  formData: FormData,
) => Promise<BulkIssueState>;

export const BULK_ISSUE_EXPIRES_AT_LABEL = "有効期限";

export const BULK_ISSUE_FORM_NAMES = {
  expiresAt: "expiresAt",
  confirmed: "confirmed",
} as const;

export const BULK_ISSUE_CONFIRMED_VALUE = "bulk-issue-confirmed";

/**
 * 結果が分からないまま送り直した発行が、409 で拒まれたときの文言。
 *
 * @remarks
 * 前回の発行が成立していることがあるので、発行されていないとは言いません。
 */
export const BULK_ISSUE_RESEND_CONFLICT_MESSAGE =
  "前回の発行がまだ処理中か、受給対象の利用者が一括発行の上限を超えています。しばらくしてから、同じ内容でもう一度発行してください。";
