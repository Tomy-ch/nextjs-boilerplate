import { describe, expect, it } from "vitest";

import { ErrorKind } from "@/errors/error-kind";
import { failedActionState, idleActionState } from "@/model/action-state";

import { BULK_ISSUE_RESEND_CONFLICT_MESSAGE, type BulkIssueState } from "./form-state";
import { resendResultOf } from "./issue-feedback";

describe("resendResultOf", () => {
  // ----- 正常系 -----
  it("409 は、どちらとも読める文言だけを持つ失敗に読み替える", () => {
    const conflicted: BulkIssueState = failedActionState({
      formError: "受給対象の利用者が一括発行の上限を超えています。発行は行われていません。",
      kind: ErrorKind.CONFLICT,
    });

    expect(resendResultOf(conflicted)).toStrictEqual(
      failedActionState({
        formError: BULK_ISSUE_RESEND_CONFLICT_MESSAGE,
        kind: ErrorKind.CONFLICT,
      }),
    );
  });

  it("409 でない失敗は読み替えずにそのまま返す", () => {
    const rejected: BulkIssueState = failedActionState({
      formError: "拒否",
      kind: ErrorKind.VALIDATION,
    });

    expect(resendResultOf(rejected)).toBe(rejected);
  });

  it("失敗でない結果はそのまま返す", () => {
    const idle: BulkIssueState = idleActionState();

    expect(resendResultOf(idle)).toBe(idle);
  });
});
