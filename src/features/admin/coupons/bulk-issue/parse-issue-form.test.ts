import { describe, expect, it } from "vitest";
import { parseBulkIssueForm } from "./parse-issue-form";

const values = {
  idempotencyKey: "0195f0c2-0000-7000-9000-0000000000f1",
  confirmed: "bulk-issue-confirmed",
  discountKind: "flat",
  discountValue: "5.00",
  scopeKind: "all",
  expiresAt: "2030-12-31T23:00:00Z",
};

function form(overrides: Partial<Record<keyof typeof values, string | null>> = {}) {
  const data = new FormData();
  for (const [name, value] of Object.entries({ ...values, ...overrides })) {
    if (value !== null) data.set(name, value);
  }
  return data;
}

describe("parseBulkIssueForm", () => {
  it("確認済みの入力を内容と冪等キーへ読む", () => {
    expect(parseBulkIssueForm(form())).toMatchObject({
      ok: true,
      idempotencyKey: values.idempotencyKey,
      draft: { scope: { kind: "all" }, expiresAt: new Date("2030-12-31T23:00:00Z") },
    });
  });

  it.each([
    { name: "キーがない", change: { idempotencyKey: null } },
    { name: "キーが不正", change: { idempotencyKey: "wrong" } },
    { name: "確認信号がない", change: { confirmed: null } },
    { name: "確認信号が違う", change: { confirmed: "wrong" } },
  ])("$name場合は送信内容が揃わないと返す", ({ change }) => {
    expect(parseBulkIssueForm(form(change))).toMatchObject({
      ok: false,
      formError: expect.stringContaining("揃っていません"),
    });
  });

  it("入力不正を欄ごとの一覧に変える", () => {
    expect(
      parseBulkIssueForm(form({ discountKind: "", scopeKind: "", expiresAt: "" })),
    ).toMatchObject({
      ok: false,
      formError: null,
      fieldErrors: {
        discountKind: [expect.any(String)],
        scopeKind: [expect.any(String)],
        expiresAt: [expect.any(String)],
      },
    });
  });
});
