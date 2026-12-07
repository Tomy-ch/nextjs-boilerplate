// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { idleActionState } from "@/model/action-state";
import type { BulkIssueAction } from "./form-state";

const { getProductCategories } = vi.hoisted(() => ({ getProductCategories: vi.fn() }));

vi.mock("@/adapters/server/api/product-masters", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/adapters/server/api/product-masters")>()),
  getProductCategories,
}));

vi.mock("./view", () => ({
  BulkIssueView: (props: { categoryOptions: unknown }) => (
    <output>{JSON.stringify(props.categoryOptions)}</output>
  ),
}));

import { BulkIssuePageContent } from "./page-content";

const issueAction: BulkIssueAction = () => Promise.resolve(idleActionState());

function assemble() {
  return BulkIssuePageContent({ issueAction });
}

beforeEach(() => {
  vi.clearAllMocks();
  getProductCategories.mockResolvedValue([{ id: "category-1", name: "家電", code: 1 }]);
});

describe("BulkIssuePageContent", () => {
  it("カテゴリを選択肢にして渡す", async () => {
    render(await assemble());
    expect(JSON.parse(screen.getByRole("status").textContent ?? "")).toEqual([
      { value: "category-1", label: "家電" },
    ]);
    expect(getProductCategories).toHaveBeenCalledOnce();
  });

  it("発行の Action を画面へそのまま渡す", async () => {
    expect((await assemble()).props.issueAction).toBe(issueAction);
  });

  it("カテゴリがなければ空の選択肢を渡す", async () => {
    getProductCategories.mockResolvedValue([]);
    render(await assemble());
    expect(screen.getByRole("status")).toHaveTextContent("[]");
  });

  it("取得失敗は画面の境界へ伝える", async () => {
    getProductCategories.mockRejectedValue(new Error("取得失敗"));
    await expect(assemble()).rejects.toThrow("取得失敗");
  });
});
