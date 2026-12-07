import { errorMetaFrom } from "@/errors/error-meta";
import type { FieldErrors } from "@/model/action-state";
import type { CouponScopeTarget } from "@/model/coupon/coupon";
import type { BulkIssueField } from "./form-state";

/** 接続先が期限を名指しした拒否を、その入力欄の文言へ写す。
 * @param error - 接続先からの拒否
 * @returns 期限欄の誤り。名指しがなければ空
 */
export function bulkIssueValidationErrors(error: unknown): FieldErrors<BulkIssueField> {
  const details = errorMetaFrom(error)?.details ?? [];

  return details.includes("expiresAt")
    ? { expiresAt: ["有効期限は受け付けられませんでした。入力し直してください。"] }
    : {};
}

/** 見つからなかった範囲対象に対応する入力欄を選ぶ。
 * @param scope - 送信した対象範囲
 * @returns 対応する欄の誤り。全商品なら対象を名指しできないため null
 */
export function bulkIssueMissingScopeErrors(
  scope: CouponScopeTarget,
): FieldErrors<BulkIssueField> | null {
  switch (scope.kind) {
    case "category":
      return {
        scopeCategoryId: ["対象のカテゴリが見つかりませんでした。クーポンは発行されていません。"],
      };
    case "product":
      return {
        scopeProductId: ["対象の商品が見つかりませんでした。クーポンは発行されていません。"],
      };
    case "all":
      return null;
  }
}
