import { describe, expect, it } from "vitest";
import { EMPTY_COUPON_SCOPE_VALUES } from "../../coupon-scope";
import { bulkIssueConfirmationOf } from "./issue-summary";

describe("bulkIssueConfirmationOf", () => {
  it("表示する内容と送る値を同じ入力から作る", () => {
    const actual = bulkIssueConfirmationOf(
      { expiresAt: "2030-12-31T23:00" },
      { kind: "flat", value: "5.00", maxAmount: "" },
      { ...EMPTY_COUPON_SCOPE_VALUES, kind: "all" },
      "",
    );
    expect(actual.summary).toEqual([
      { term: "値引き", detail: "5.00 ドル引き" },
      { term: "値引きの対象", detail: "全商品" },
      { term: "入力した有効期限（端末の時間帯）", detail: "2030/12/31 23:00" },
    ]);
    expect(actual.fields).toContainEqual(["discountKind", "flat"]);
    expect(actual.fields).toContainEqual(["scopeKind", "all"]);
    expect(actual.fields.find(([name]) => name === "expiresAt")?.[1]).toBe(
      "2030-12-31T14:00:00.000Z",
    );
  });
});
