import { ErrorKind } from "@/errors/error-kind";
import { failedActionState } from "@/model/action-state";

import { BULK_ISSUE_RESEND_CONFLICT_MESSAGE, type BulkIssueState } from "./form-state";

/**
 * 結果が分からないまま送り直した発行の結果を、画面が見せる形へ読み替える。
 *
 * @param state - 送り直した発行の結果
 * @returns 409 なら、どちらとも読める全体の文言だけを持つ失敗。それ以外はそのまま
 */
export function resendResultOf(state: BulkIssueState): BulkIssueState {
  if (state.status !== "error" || state.kind !== ErrorKind.CONFLICT) {
    return state;
  }

  return failedActionState({
    formError: BULK_ISSUE_RESEND_CONFLICT_MESSAGE,
    kind: ErrorKind.CONFLICT,
  });
}
