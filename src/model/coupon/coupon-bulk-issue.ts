import type { CouponDiscount, CouponScopeTarget } from "./coupon";

export type CouponBulkIssueDraft = {
  readonly discount: CouponDiscount;
  readonly scope: CouponScopeTarget;
  readonly expiresAt: Date;
};

export type CouponBulkIssueResult = {
  readonly issuedAt: string;
  readonly expiresAt: string;
  readonly recipientCount: number;
  readonly issuedCouponCount: number;
};
