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
