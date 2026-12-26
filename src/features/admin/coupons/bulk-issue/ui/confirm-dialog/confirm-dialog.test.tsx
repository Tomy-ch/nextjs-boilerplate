// @vitest-environment jsdom

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";
import { BulkIssueConfirmDialog, type BulkIssueConfirmDialogProps } from "./confirm-dialog";

const confirmation = {
  fields: [
    ["expiresAt", "2030-12-31T23:00:00Z"],
    ["discountKind", "flat"],
  ] as const,
  summary: [{ term: "値引き", detail: "5 ドル引き" }],
};

function renderDialog(overrides: Partial<BulkIssueConfirmDialogProps> = {}) {
  const props: BulkIssueConfirmDialogProps = {
    open: true,
    pending: false,
    onDismiss: vi.fn(),
    formAction: vi.fn(),
    confirmation,
    idempotencyKey: "0195f0c2-0000-7000-9000-0000000000f1",
    failures: [],
    outcomeOpen: false,
    ...overrides,
  };
  render(<BulkIssueConfirmDialog {...props} />);
  return props;
}

describe("BulkIssueConfirmDialog", () => {
  it("閉じているときは確認を出さない", () => {
    renderDialog({ open: false });
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("全員に一枚、取消不可、押し直しで再発行を確認内に示す", async () => {
    renderDialog();
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("退会していない全員へ 1 枚ずつ発行します");
    expect(dialog).toHaveTextContent("発行は取り消せません");
    expect(dialog).toHaveTextContent("全員へもう 1 枚ずつ発行されます");
    expect(within(dialog).getByRole("term")).toHaveTextContent("値引き");
    expect(within(dialog).getByRole("definition")).toHaveTextContent("5 ドル引き");
  });

  it("送信時に内容、冪等キー、確認信号を載せる", async () => {
    const props = renderDialog();
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "全員へ発行する" }));
    const data = vi.mocked(props.formAction).mock.calls[0]?.[0];
    expect([...(data?.entries() ?? [])]).toEqual([
      ["expiresAt", "2030-12-31T23:00:00Z"],
      ["discountKind", "flat"],
      ["idempotencyKey", props.idempotencyKey],
      ["confirmed", "bulk-issue-confirmed"],
    ]);
    expect(props.onDismiss).not.toHaveBeenCalled();
  });

  it("取り消すと送らない", async () => {
    const props = renderDialog();
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "やめる" }));
    expect(props.formAction).not.toHaveBeenCalled();
    expect(props.onDismiss).toHaveBeenCalledOnce();
  });

  it("応答待ちはやめる操作と Escape で確認を閉じさせない", async () => {
    const props = renderDialog({ pending: true });
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByRole("button", { name: "やめる" })).toBeDisabled();
    await userEvent.keyboard("{Escape}");
    expect(props.onDismiss).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("失敗は確認内に示す", async () => {
    renderDialog({ failures: ["接続できません", "再送してください"] });
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByRole("alert")).toHaveTextContent("接続できません");
    expect(within(dialog).getByRole("alert")).toHaveTextContent("再送してください");
    expect(within(dialog).getByRole("alert")).toHaveTextContent("一括発行できませんでした");
  });

  it("結果が定まらない失敗の見出しでは、発行できなかったと言い切らない", async () => {
    renderDialog({ failures: ["接続できません"], outcomeOpen: true });
    const alert = within(await screen.findByRole("alertdialog")).getByRole("alert");
    expect(alert).toHaveTextContent("結果を確認できませんでした");
    expect(alert).not.toHaveTextContent("一括発行できませんでした");
  });

  it("結果が定まらない失敗を示した確認も、アクセシビリティ違反を持たない", async () => {
    renderDialog({ failures: ["接続できません"], outcomeOpen: true });
    const dialog = await screen.findByRole("alertdialog");
    expect((await axe(dialog)).violations).toEqual([]);
  });
});
