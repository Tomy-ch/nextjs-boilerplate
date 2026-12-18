"use server";

import { redirect, unstable_rethrow } from "next/navigation";
import { bulkIssueCoupons } from "@/adapters/server/api/coupons";
import { findAppError, isUnauthenticated } from "@/errors/app-error";
import { ErrorKind } from "@/errors/error-kind";
import type { BulkIssueState } from "@/features/admin/coupons/bulk-issue/form-state";
import {
  bulkIssueMissingScopeErrors,
  bulkIssueValidationErrors,
} from "@/features/admin/coupons/bulk-issue/issue-rejection";
import { parseBulkIssueForm } from "@/features/admin/coupons/bulk-issue/parse-issue-form";
import { ADMIN_BULK_ISSUE_PATH } from "@/features/admin/paths";
import { loginPath } from "@/features/auth/facade/paths";
import {
  actionStateFromError,
  failedActionState,
  succeededActionState,
} from "@/model/action-state";
import { assertAdmin } from "../assert-admin";

/**
 * 管理者を確かめて一括発行を受け付け、画面の送信状態へ写す。
 *
 * @param _previous - 直前の送信状態
 * @param formData - 確認から送られた入力
 * @returns 発行結果または拒否の状態
 */
export async function bulkIssueCouponsAction(
  _previous: BulkIssueState,
  formData: FormData,
): Promise<BulkIssueState> {
  try {
    await assertAdmin(ADMIN_BULK_ISSUE_PATH);
  } catch (error) {
    unstable_rethrow(error);
    return actionStateFromError(error);
  }

  const parsed = parseBulkIssueForm(formData);

  if (!parsed.ok) {
    return failedActionState({ formError: parsed.formError, fieldErrors: parsed.fieldErrors });
  }

  try {
    return succeededActionState(await bulkIssueCoupons(parsed.draft, parsed.idempotencyKey));
  } catch (error) {
    if (isUnauthenticated(error)) redirect(loginPath(ADMIN_BULK_ISSUE_PATH));

    const kind = findAppError(error)?.kind;

    switch (kind) {
      case ErrorKind.CONFLICT:
        return failedActionState({
          formError: "受給対象の利用者が一括発行の上限を超えています。発行は行われていません。",
          kind,
        });
      case ErrorKind.NOT_FOUND: {
        const fieldErrors = bulkIssueMissingScopeErrors(parsed.draft.scope);

        return fieldErrors === null
          ? failedActionState({
              formError: "対象が見つかりませんでした。発行は行われていません。",
              kind,
            })
          : failedActionState({ formError: null, fieldErrors, kind });
      }
      case ErrorKind.VALIDATION: {
        const fieldErrors = bulkIssueValidationErrors(error);

        return Object.keys(fieldErrors).length === 0
          ? failedActionState({
              formError:
                "入力内容を受け付けられませんでした。値引き・対象・有効期限を確認してください。",
              kind,
            })
          : failedActionState({ formError: null, fieldErrors, kind });
      }
      default:
        return actionStateFromError(error);
    }
  }
}
