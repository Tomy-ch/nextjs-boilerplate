import { describe, expect, it } from "vitest";
import { createAppError } from "@/errors/app-error";
import { ErrorKind } from "@/errors/error-kind";
import { withErrorDetails } from "@/errors/error-meta";
import { toProductCategoryId, toProductId } from "@/model/product/product";
import { bulkIssueMissingScopeErrors, bulkIssueValidationErrors } from "./issue-rejection";

describe("bulkIssueValidationErrors", () => {
  it("期限を名指しした拒否を期限欄へ載せる", () => {
    const error = createAppError(ErrorKind.VALIDATION, {
      cause: withErrorDetails(new Error("拒否"), ["expiresAt"]),
    });
    expect(bulkIssueValidationErrors(error)).toEqual({
      expiresAt: [expect.stringContaining("有効期限")],
    });
  });

  it("期限のない拒否は欄へ載せない", () => {
    expect(bulkIssueValidationErrors(new Error("拒否"))).toEqual({});
  });
});

describe("bulkIssueMissingScopeErrors", () => {
  it("カテゴリを失えばカテゴリ欄へ返す", () => {
    expect(
      bulkIssueMissingScopeErrors({
        kind: "category",
        categoryId: toProductCategoryId("0195f0c2-0000-7000-9000-0000000000c1"),
      }),
    ).toEqual({ scopeCategoryId: [expect.stringContaining("カテゴリが見つかりません")] });
  });

  it("商品を失えば商品欄へ返す", () => {
    expect(
      bulkIssueMissingScopeErrors({
        kind: "product",
        productId: toProductId("0195f0c2-0000-7000-9000-0000000000c1"),
      }),
    ).toEqual({ scopeProductId: [expect.stringContaining("商品が見つかりません")] });
  });

  it("全商品なら失った対象を特定しない", () => {
    expect(bulkIssueMissingScopeErrors({ kind: "all" })).toBeNull();
  });
});
