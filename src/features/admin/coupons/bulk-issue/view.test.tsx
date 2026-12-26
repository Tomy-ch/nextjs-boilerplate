// @vitest-environment jsdom

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";
import { ErrorKind } from "@/errors/error-kind";
import { failedActionState, idleActionState, succeededActionState } from "@/model/action-state";
import { IDEMPOTENCY_KEY_FIELD } from "@/model/idempotency-key";
import type { BulkIssueAction, BulkIssueState } from "./form-state";

import { BulkIssueView } from "./view";

const idle = async () => ({ status: "idle" as const });
const result = {
  issuedAt: "2026-12-07T03:00:00Z",
  expiresAt: "2030-12-31T23:00:00Z",
  recipientCount: 1204,
  issuedCouponCount: 1204,
};

const EITHER_MEANING = /前回の発行がまだ処理中か、.*一括発行の上限を超えています/;

function sending(...results: BulkIssueState[]) {
  const action = vi.fn<BulkIssueAction>(() => Promise.resolve(idleActionState()));
  for (const item of results) action.mockResolvedValueOnce(item);
  return action;
}

async function fill() {
  await userEvent.click(screen.getByRole("radio", { name: "定額" }));
  await userEvent.type(screen.getByRole("textbox", { name: "値引き額（ドル）" }), "5.00");
  await userEvent.click(screen.getByRole("radio", { name: "全商品" }));
  fireEvent.change(screen.getByLabelText("有効期限"), { target: { value: "2030-12-31T23:00" } });
}

async function confirm() {
  await userEvent.click(screen.getByRole("button", { name: "内容を確認する" }));
  return screen.findByRole("alertdialog");
}

async function send(dialog: HTMLElement) {
  await userEvent.click(within(dialog).getByRole("button", { name: "全員へ発行する" }));
}

function sent(action: ReturnType<typeof sending>, index: number): FormData {
  const data = action.mock.calls[index]?.[1];
  if (data === undefined) throw new Error("送信がありません");
  return data;
}

describe("BulkIssueView", () => {
  it("受給者を指定する欄を置かず、全利用者へ発行することを示す", () => {
    render(<BulkIssueView categoryOptions={[]} issueAction={idle} />);

    expect(screen.getByText(/退会していない全利用者へ/)).toBeVisible();
    expect(screen.queryByRole("textbox", { name: /受給者|利用者/ })).not.toBeInTheDocument();
  });

  it("アクセシビリティ違反を持たない", async () => {
    const { container } = render(<BulkIssueView categoryOptions={[]} issueAction={idle} />);

    expect((await axe(container)).violations).toEqual([]);
  });

  it("期限を空欄で離れると期限欄に誤りを示し、確認を開かない", async () => {
    render(<BulkIssueView categoryOptions={[]} issueAction={idle} />);
    await userEvent.click(screen.getByLabelText("有効期限"));
    await userEvent.tab();
    expect(screen.getByText("有効期限を入力してください。")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "内容を確認する" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("カテゴリ指定では選択した名前を確認で復唱する", async () => {
    render(
      <BulkIssueView
        categoryOptions={[{ label: "家電", value: "0195f0c2-0000-7000-9000-0000000000c1" }]}
        issueAction={idle}
      />,
    );
    await userEvent.click(screen.getByRole("radio", { name: "定額" }));
    await userEvent.type(screen.getByRole("textbox", { name: "値引き額（ドル）" }), "5.00");
    await userEvent.click(screen.getByRole("radio", { name: "特定のカテゴリ" }));
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "カテゴリ" }),
      "0195f0c2-0000-7000-9000-0000000000c1",
    );
    fireEvent.change(screen.getByLabelText("有効期限"), { target: { value: "2030-12-31T23:00" } });
    expect(await confirm()).toHaveTextContent("家電");
  });

  it("確認で全員1枚、取消不可、押し直しの意味を示し、やめても送らない", async () => {
    const action = sending();
    render(<BulkIssueView categoryOptions={[]} issueAction={action} />);
    await fill();
    const dialog = await confirm();
    expect(dialog).toHaveTextContent("退会していない全員へ 1 枚ずつ発行します");
    expect(dialog).toHaveTextContent("発行は取り消せません");
    expect(dialog).toHaveTextContent("全員へもう 1 枚ずつ発行されます");
    await userEvent.click(within(dialog).getByRole("button", { name: "やめる" }));
    expect(action).not.toHaveBeenCalled();
  });

  it("成功結果に人数、枚数、発行日時を出す", async () => {
    render(
      <BulkIssueView categoryOptions={[]} issueAction={sending(succeededActionState(result))} />,
    );
    await fill();
    await send(await confirm());
    expect(await screen.findByText("一括発行が完了しました")).toBeInTheDocument();
    expect(screen.getByText("1,204 人")).toBeInTheDocument();
    expect(screen.getByText("1,204 枚")).toBeInTheDocument();
    expect(screen.getByText(/2026\/12\/07/)).toBeInTheDocument();
  });

  it("成功後に新しい発行を選ぶと別の冪等キーで送る", async () => {
    const action = sending(succeededActionState(result));
    render(<BulkIssueView categoryOptions={[]} issueAction={action} />);
    await fill();
    await send(await confirm());
    await screen.findByText("一括発行が完了しました");
    await userEvent.click(screen.getByRole("button", { name: "新しく一括発行する" }));
    await fill();
    await send(await confirm());
    await waitFor(() => expect(action).toHaveBeenCalledTimes(2));
    expect(sent(action, 1).get(IDEMPOTENCY_KEY_FIELD)).not.toBe(
      sent(action, 0).get(IDEMPOTENCY_KEY_FIELD),
    );
  });

  it("応答待ちは確認を閉じられず、条件も変えられない", async () => {
    const waiting = Promise.withResolvers<BulkIssueState>();
    const action = vi.fn<BulkIssueAction>(() => waiting.promise);
    render(<BulkIssueView categoryOptions={[]} issueAction={action} />);
    await fill();
    const dialog = await confirm();
    await send(dialog);
    expect(await within(dialog).findByRole("button", { name: "発行しています…" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "やめる" })).toBeDisabled();
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(screen.getByLabelText("有効期限")).toBeDisabled();
    await act(async () => waiting.resolve(succeededActionState(result)));
  });

  it("0人でも成功を示す", async () => {
    render(
      <BulkIssueView
        categoryOptions={[]}
        issueAction={sending(
          succeededActionState({ ...result, recipientCount: 0, issuedCouponCount: 0 }),
        )}
      />,
    );
    await fill();
    await send(await confirm());
    expect(await screen.findByText("0 人")).toBeInTheDocument();
    expect(screen.getByText("0 枚")).toBeInTheDocument();
  });

  it("409は確定した拒否として次のキーを作る", async () => {
    const action = sending(
      failedActionState({ formError: "人数が上限を超えました", kind: ErrorKind.CONFLICT }),
    );
    render(<BulkIssueView categoryOptions={[]} issueAction={action} />);
    await fill();
    const dialog = await confirm();
    await send(dialog);
    expect(await within(dialog).findByText("人数が上限を超えました")).toBeInTheDocument();
    expect(screen.getByLabelText("有効期限")).toBeEnabled();
    await send(dialog);
    await waitFor(() => expect(action).toHaveBeenCalledTimes(2));
    expect(sent(action, 1).get(IDEMPOTENCY_KEY_FIELD)).not.toBe(
      sent(action, 0).get(IDEMPOTENCY_KEY_FIELD),
    );
  });

  it("結果不明の失敗では欄を止めて同じ内容とキーで再送する", async () => {
    const action = sending(
      failedActionState({ formError: "一時的に接続できません", kind: ErrorKind.UNAVAILABLE }),
    );
    render(<BulkIssueView categoryOptions={[]} issueAction={action} />);
    await fill();
    const dialog = await confirm();
    await send(dialog);
    expect(await within(dialog).findByText("一時的に接続できません")).toBeInTheDocument();
    expect(screen.getByLabelText("有効期限")).toBeDisabled();
    expect(
      screen.getByText(/前回の発行結果が分かるまで、内容は変えられません/),
    ).toBeInTheDocument();
    await send(dialog);
    await waitFor(() => expect(action).toHaveBeenCalledTimes(2));
    expect([...sent(action, 1).entries()]).toEqual([...sent(action, 0).entries()]);
  });

  it("結果不明のあとの送り直しが続けて 409 でも、どちらとも読める文言を出し、欄を止めたまま同じ内容とキーで再送する", async () => {
    const limitExceeded = (): BulkIssueState =>
      failedActionState({
        formError: "受給対象の利用者が一括発行の上限を超えています。発行は行われていません。",
        kind: ErrorKind.CONFLICT,
      });
    const action = sending(
      failedActionState({ formError: "接続できません", kind: ErrorKind.UNAVAILABLE }),
      limitExceeded(),
      limitExceeded(),
    );
    render(<BulkIssueView categoryOptions={[]} issueAction={action} />);
    await fill();
    const dialog = await confirm();
    await send(dialog);
    await within(dialog).findByText("接続できません");
    await send(dialog);

    expect(await within(dialog).findByText(EITHER_MEANING)).toBeInTheDocument();
    expect(within(dialog).queryByText(/発行は行われていません/)).not.toBeInTheDocument();
    expect(within(dialog).getByText("結果を確認できませんでした")).toBeInTheDocument();
    expect(screen.getByLabelText("有効期限")).toBeDisabled();

    await send(dialog);
    await waitFor(() => expect(action).toHaveBeenCalledTimes(3));
    await within(dialog).findByRole("button", { name: "全員へ発行する" });

    expect(within(dialog).getByText(EITHER_MEANING)).toBeInTheDocument();
    expect(within(dialog).getByText("結果を確認できませんでした")).toBeInTheDocument();
    expect(screen.getByLabelText("有効期限")).toBeDisabled();

    await send(dialog);
    await waitFor(() => expect(action).toHaveBeenCalledTimes(4));

    const first = [...sent(action, 0).entries()];

    expect([1, 2, 3].map((index) => [...sent(action, index).entries()])).toEqual([
      first,
      first,
      first,
    ]);
  });

  it("結果不明のあとの送り直しが 409 のあとに期限欄を拒まれたら、欄の止めを解き、次は別のキーで送る", async () => {
    const action = sending(
      failedActionState({ formError: "接続できません", kind: ErrorKind.UNAVAILABLE }),
      failedActionState({ formError: "上限を超えています", kind: ErrorKind.CONFLICT }),
      failedActionState({
        formError: null,
        fieldErrors: { expiresAt: ["期限を直してください"] },
        kind: ErrorKind.VALIDATION,
      }),
    );
    render(<BulkIssueView categoryOptions={[]} issueAction={action} />);
    await fill();
    const dialog = await confirm();
    await send(dialog);
    await within(dialog).findByText("接続できません");
    await send(dialog);
    await within(dialog).findByText(EITHER_MEANING);
    await send(dialog);

    expect(await screen.findByText("期限を直してください")).toBeInTheDocument();
    expect(screen.getByLabelText("有効期限")).toBeEnabled();

    await send(await confirm());
    await waitFor(() => expect(action).toHaveBeenCalledTimes(4));

    expect(sent(action, 3).get(IDEMPOTENCY_KEY_FIELD)).not.toBe(
      sent(action, 2).get(IDEMPOTENCY_KEY_FIELD),
    );
  });

  it("期限欄の拒否では確認を閉じ、期限を入力し直せる", async () => {
    const action = sending(
      failedActionState({
        formError: null,
        fieldErrors: { expiresAt: ["期限を直してください"] },
        kind: ErrorKind.VALIDATION,
      }),
    );
    render(<BulkIssueView categoryOptions={[]} issueAction={action} />);
    await fill();
    await send(await confirm());
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.getByText("期限を直してください")).toBeInTheDocument();
    expect(screen.getByLabelText("有効期限")).toBeEnabled();
  });
});
