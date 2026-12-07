// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EMPTY_COUPON_DISCOUNT_VALUES } from "../../coupon-discount";
import { EMPTY_COUPON_SCOPE_VALUES } from "../../coupon-scope";
import { useBulkIssueValues } from "./use-bulk-issue-values";

describe("useBulkIssueValues", () => {
  it("空欄から始め、正しい入力なら確認へ進める", () => {
    const { result } = renderHook(() => useBulkIssueValues());
    expect(result.current.own).toEqual({ expiresAt: "" });
    expect(result.current.discount).toBe(EMPTY_COUPON_DISCOUNT_VALUES);
    expect(result.current.scope).toBe(EMPTY_COUPON_SCOPE_VALUES);
    act(() => result.current.setOwn("expiresAt", "2030-12-31T23:00"));
    act(() => result.current.setDiscount({ kind: "flat", value: "5", maxAmount: "" }));
    act(() => result.current.setScope({ ...EMPTY_COUPON_SCOPE_VALUES, kind: "all" }));
    let valid = false;
    act(() => {
      valid = result.current.touchAll();
    });
    expect(valid).toBe(true);
    expect(result.current.errors).toEqual({});
    act(() => result.current.reset());
    expect(result.current.dirty).toBe(false);
    expect(result.current.own).toEqual({ expiresAt: "" });
  });

  it("期限がなければその欄に誤りを示す", () => {
    const { result } = renderHook(() => useBulkIssueValues());
    act(() => result.current.touch("expiresAt"));
    expect(result.current.errors.expiresAt).toBe("有効期限を入力してください。");
  });
});
