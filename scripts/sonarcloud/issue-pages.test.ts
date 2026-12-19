import { describe, expect, it } from "vitest";

import { issuePageCount, mergeIssuePages } from "./issue-pages";

/** `/api/issues/search` の応答 1 ページ。 */
function page(
  total: number,
  issueKeys: readonly string[],
  componentKeys: readonly string[],
): Record<string, unknown> {
  return {
    paging: { pageIndex: 1, pageSize: 500, total },
    issues: issueKeys.map((key) => ({ key, rule: "typescript:S1234" })),
    components: componentKeys.map((key) => ({ key })),
  };
}

describe("issuePageCount", () => {
  // ----- 正常系 -----
  it("所見が 0 件でも 1 ページ目だけを取る", () => {
    expect(issuePageCount(page(0, [], []))).toBe(1);
  });

  it("1 ページに収まる件数なら 1 ページ", () => {
    expect(issuePageCount(page(500, [], []))).toBe(1);
  });

  it("1 ページを超えた件数は、端数のページまで取る", () => {
    expect(issuePageCount(page(501, [], []))).toBe(2);
  });

  it("SonarCloud が返せる上限ちょうどなら、そこまでのページを取る", () => {
    expect(issuePageCount(page(10_000, [], []))).toBe(20);
  });

  // ----- 異常系 -----
  it("SonarCloud が返せる上限を超えたら、取らずに止める", () => {
    expect(() => issuePageCount(page(10_001, [], []))).toThrow("10001 件");
  });

  it("paging.total が読めなければ止める", () => {
    expect(() => issuePageCount({ issues: [] })).toThrow("paging.total");
  });
});

describe("mergeIssuePages", () => {
  // ----- 正常系 -----
  it("2 ページの所見と component を 1 つの応答へ結合する", () => {
    const merged = mergeIssuePages([
      page(3, ["AX-1", "AX-2"], ["example_project:src/a.ts"]),
      page(3, ["AX-3"], ["example_project:src/b.ts"]),
    ]);

    expect(merged).toEqual({
      issues: [
        { key: "AX-1", rule: "typescript:S1234" },
        { key: "AX-2", rule: "typescript:S1234" },
        { key: "AX-3", rule: "typescript:S1234" },
      ],
      components: [{ key: "example_project:src/a.ts" }, { key: "example_project:src/b.ts" }],
      paging: { pageIndex: 1, pageSize: 3, total: 3 },
    });
  });

  it("ページの境目で重なった所見と component は 1 つにする", () => {
    const merged = mergeIssuePages([
      page(2, ["AX-1", "AX-2"], ["example_project:src/a.ts"]),
      page(2, ["AX-2"], ["example_project:src/a.ts"]),
    ]);

    expect(merged.issues).toEqual([
      { key: "AX-1", rule: "typescript:S1234" },
      { key: "AX-2", rule: "typescript:S1234" },
    ]);
    expect(merged.components).toEqual([{ key: "example_project:src/a.ts" }]);
  });

  it("key を持たない要素は重複とみなさずすべて残す", () => {
    const merged = mergeIssuePages([
      { paging: { total: 2 }, issues: [{ rule: "a" }, { rule: "a" }], components: [] },
    ]);

    expect(merged.issues).toEqual([{ rule: "a" }, { rule: "a" }]);
  });

  // ----- 異常系 -----
  it("結合した所見が paging.total に届かなければ止める", () => {
    expect(() => mergeIssuePages([page(501, ["AX-1"], [])])).toThrow(
      "501 件のうち 1 件しか取得できませんでした",
    );
  });

  it("1 ページ目の paging.total が読めなければ止める", () => {
    expect(() => mergeIssuePages([{ issues: [] }])).toThrow("paging.total");
  });
});
