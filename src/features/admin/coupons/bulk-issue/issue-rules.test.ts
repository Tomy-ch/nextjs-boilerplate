import { describe, expect, it } from "vitest";
import { EMPTY_COUPON_DISCOUNT_VALUES } from "../../coupon-discount";
import { EMPTY_COUPON_SCOPE_VALUES } from "../../coupon-scope";
import { bulkIssueSubmissionOf, toBulkIssueDraft } from "./issue-rules";

const discount = { kind: "flat" as const, value: "5.00", maxAmount: "" };
const scope = { ...EMPTY_COUPON_SCOPE_VALUES, kind: "all" as const };

describe("bulkIssueSubmissionOf", () => {
  it("端末の日時を送信用の瞬間に変え、値引きと対象を保つ", () => {
    const actual = bulkIssueSubmissionOf({ expiresAt: "2030-12-31T23:00" }, discount, scope);
    expect(actual.own.expiresAt).toBe("2030-12-31T14:00:00.000Z");
    expect(actual.discount).toBe(discount);
    expect(actual.scope).toBe(scope);
  });
});

describe("toBulkIssueDraft", () => {
  it("正しい値を一括発行の内容へ読む", () => {
    const actual = toBulkIssueDraft({
      own: { expiresAt: "2030-12-31T23:00:00Z" },
      discount,
      scope,
    });
    expect(actual).toMatchObject({
      ok: true,
      draft: { discount: { kind: "flat", value: "5.00" }, scope: { kind: "all" } },
    });
  });

  it("期限と値引きと対象をそれぞれ拒否する", () => {
    const actual = toBulkIssueDraft({
      own: { expiresAt: "" },
      discount: EMPTY_COUPON_DISCOUNT_VALUES,
      scope: EMPTY_COUPON_SCOPE_VALUES,
    });
    expect(actual).toMatchObject({
      ok: false,
      errors: {
        expiresAt: "有効期限を入力してください。",
        discountKind: expect.any(String),
        scopeKind: expect.any(String),
      },
    });
  });
});
