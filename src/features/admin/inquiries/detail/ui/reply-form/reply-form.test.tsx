// @vitest-environment jsdom

import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useActionState } from "react";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { axe } from "vitest-axe";

import { failedActionState, idleActionState, succeededActionState } from "@/model/action-state";
import { toInquiryId } from "@/model/inquiry/inquiry";

import { REPLY_BODY_FIELD } from "../../../form-names";
import { AdminInquiryReplyForm } from "./reply-form";

const KEY = "00000000-0000-4000-8000-000000000001";

const INQUIRY_ID = toInquiryId("0198a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a60");

function renderForm(overrides: Partial<Parameters<typeof AdminInquiryReplyForm>[0]> = {}) {
  return render(
    <AdminInquiryReplyForm
      action={vi.fn()}
      idempotencyKey={KEY}
      keyRef={vi.fn()}
      inquiryId={INQUIRY_ID}
      outcomeOpen={false}
      pending={false}
      state={idleActionState<void, typeof REPLY_BODY_FIELD>()}
      {...overrides}
    />,
  );
}

const ignoreKeyRef = () => undefined;

/** 送信を `useActionState` につないだ AdminInquiryReplyForm を描く。 */
function Connected({ send }: { send: (formData: FormData) => Promise<null> }) {
  const [, dispatch, pending] = useActionState<null, FormData>(
    (_previous, formData) => send(formData),
    null,
  );

  return (
    <AdminInquiryReplyForm
      action={dispatch}
      idempotencyKey={KEY}
      keyRef={ignoreKeyRef}
      inquiryId={INQUIRY_ID}
      outcomeOpen={false}
      pending={pending}
      state={idleActionState<void, typeof REPLY_BODY_FIELD>()}
    />
  );
}

describe("AdminInquiryReplyForm", () => {
  it("回答先を送信に載せる", () => {
    const { container } = renderForm();

    expect(container.querySelector('input[name="inquiryId"]')).toHaveValue(INQUIRY_ID);
  });

  it("冪等キーを送信に載せる", () => {
    const { container } = renderForm();

    expect(container.querySelector('input[name="idempotencyKey"]')).toHaveValue(KEY);
  });

  it("冪等キーの欄を、受け取った ref へ渡す", () => {
    const keyRef = vi.fn();
    const { container } = renderForm({ keyRef });

    expect(keyRef).toHaveBeenCalledWith(container.querySelector('input[name="idempotencyKey"]'));
  });

  it("空でも送信の操作は押せる", () => {
    renderForm();

    expect(screen.getByRole("button", { name: "回答する" })).toBeEnabled();
  });

  it("本文が必須であることを入力欄と印で伝える", () => {
    renderForm();

    expect(screen.getByLabelText("回答")).toHaveAttribute("aria-required", "true");
    expect(screen.getByText("必須")).toBeVisible();
  });

  it.each([
    ["空", ""],
    ["空白だけ", "   "],
  ])("%sのまま押したら送らず、入力を促す文言を欄に紐づけて出す", async (_label, body) => {
    const user = userEvent.setup();
    const action = vi.fn();

    renderForm({ action });

    const textarea = screen.getByLabelText("回答");

    if (body !== "") {
      await user.type(textarea, body);
    }
    await user.click(screen.getByRole("button", { name: "回答する" }));

    expect(action).not.toHaveBeenCalled();
    expect(textarea).toHaveAttribute("aria-invalid", "true");
    expect(textarea).toHaveAccessibleDescription("本文を入力してください。");
  });

  it("空のまま押した後に書き始めると、入力を促す文言を消す", async () => {
    const user = userEvent.setup();

    renderForm();
    await user.click(screen.getByRole("button", { name: "回答する" }));
    await user.type(screen.getByLabelText("回答"), "回");

    expect(screen.queryByText("本文を入力してください。")).not.toBeInTheDocument();
  });

  it("書きかけがあれば、押したら送り、入力を促す文言は出さない", async () => {
    const action = vi.fn();

    renderForm({ action });

    await userEvent.type(screen.getByLabelText("回答"), "承知しました。");
    await userEvent.click(screen.getByRole("button", { name: "回答する" }));

    expect(action).toHaveBeenCalledOnce();
    expect(screen.queryByText("本文を入力してください。")).not.toBeInTheDocument();
  });

  it("送信中は二重に送れない", () => {
    renderForm({ pending: true });

    expect(screen.getByRole("button", { name: "送信中" })).toBeDisabled();
  });

  it("送信中は本文を書き換えさせず、値は送信に載せ続ける", () => {
    renderForm({ pending: true });

    expect(screen.getByLabelText("回答")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("回答")).toBeEnabled();
  });

  it("続けて送っても、1 回目だけを渡す", async () => {
    const action = vi.fn<(formData: FormData) => void>();
    renderForm({ action });
    const textarea = screen.getByLabelText<HTMLTextAreaElement>("回答");
    await userEvent.setup().type(textarea, "本文");

    await act(async () => {
      textarea.form?.requestSubmit();
      textarea.form?.requestSubmit();
    });

    expect(action).toHaveBeenCalledOnce();
  });

  it("押した後に書き換えていても、応答を待つあいだも応答の後も、送った本文を欄に出す", async () => {
    let answer: () => void = () => undefined;
    const send = vi.fn(
      (_formData: FormData) =>
        new Promise<null>((resolve) => {
          answer = () => resolve(null);
        }),
    );
    render(<Connected send={send} />);
    const textarea = screen.getByLabelText<HTMLTextAreaElement>("回答");
    await userEvent.setup().type(textarea, "書き換えた本文");
    const PlainFormData = FormData;
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    vi.stubGlobal(
      "FormData",
      class extends PlainFormData {
        constructor(form?: HTMLFormElement, submitter?: HTMLElement | null) {
          super(form, submitter);
          textarea.value = "書き換えた本文";
        }
      },
    );

    await act(async () => {
      textarea.value = "送った本文";
      textarea.form?.requestSubmit();
    });

    expect(send.mock.calls[0]?.[0].get(REPLY_BODY_FIELD)).toBe("送った本文");
    expect(textarea).toHaveAttribute("readOnly");
    expect(textarea).toHaveValue("送った本文");

    await act(async () => answer());

    expect(textarea).not.toHaveAttribute("readOnly");
    expect(textarea).toHaveValue("送った本文");
  });

  it("修飾キーつきの Enter では送らない", async () => {
    renderForm();

    const textarea = screen.getByLabelText("回答");
    const submit = vi.fn((event: SubmitEvent) => event.preventDefault());

    textarea.closest("form")?.addEventListener("submit", submit);
    await userEvent.type(textarea, "回答");
    await userEvent.type(textarea, "{Meta>}{Enter}{/Meta}");

    expect(submit).not.toHaveBeenCalled();
  });

  it("成立したら書きかけを片付ける", async () => {
    const { rerender } = renderForm();
    const textarea = screen.getByLabelText("回答");

    await userEvent.type(textarea, "回答");
    rerender(
      <AdminInquiryReplyForm
        action={vi.fn()}
        idempotencyKey={KEY}
        keyRef={vi.fn()}
        inquiryId={INQUIRY_ID}
        outcomeOpen={false}
        pending={false}
        state={succeededActionState<void, typeof REPLY_BODY_FIELD>(undefined)}
      />,
    );

    expect(textarea).toHaveValue("");
  });

  it("通らなかった送信では書きかけを残す", async () => {
    const { rerender } = renderForm();
    const textarea = screen.getByLabelText("回答");

    await userEvent.type(textarea, "打ち直したくない回答");
    rerender(
      <AdminInquiryReplyForm
        action={vi.fn()}
        idempotencyKey={KEY}
        keyRef={vi.fn()}
        inquiryId={INQUIRY_ID}
        outcomeOpen={false}
        pending={false}
        state={failedActionState<void, typeof REPLY_BODY_FIELD>({ formError: "失敗" })}
      />,
    );

    expect(textarea).toHaveValue("打ち直したくない回答");
  });

  it("結果が定まらないあいだは本文を書き換えさせず、理由を欄に結ぶ", async () => {
    const { rerender } = renderForm();
    const textarea = screen.getByLabelText("回答");

    await userEvent.type(textarea, "送った本文");
    rerender(
      <AdminInquiryReplyForm
        action={vi.fn()}
        idempotencyKey={KEY}
        keyRef={vi.fn()}
        inquiryId={INQUIRY_ID}
        outcomeOpen={true}
        pending={false}
        state={failedActionState<void, typeof REPLY_BODY_FIELD>({ formError: "失敗" })}
      />,
    );
    await userEvent.type(textarea, "を書き換える");

    expect(textarea).toHaveValue("送った本文");
    expect(textarea).toHaveAccessibleDescription(
      "前回の回答の結果が分かるまで、本文は書き換えられません。同じ本文でもう一度回答してください。",
    );
  });

  it("結果が定まったら、また書き換えられる", async () => {
    const { rerender } = renderForm();
    const textarea = screen.getByLabelText("回答");

    rerender(
      <AdminInquiryReplyForm
        action={vi.fn()}
        idempotencyKey={KEY}
        keyRef={vi.fn()}
        inquiryId={INQUIRY_ID}
        outcomeOpen={true}
        pending={false}
        state={failedActionState<void, typeof REPLY_BODY_FIELD>({ formError: "失敗" })}
      />,
    );
    rerender(
      <AdminInquiryReplyForm
        action={vi.fn()}
        idempotencyKey={KEY}
        keyRef={vi.fn()}
        inquiryId={INQUIRY_ID}
        outcomeOpen={false}
        pending={false}
        state={failedActionState<void, typeof REPLY_BODY_FIELD>({ formError: "失敗" })}
      />,
    );
    await userEvent.type(textarea, "本文");

    expect(textarea).toHaveValue("本文");
    expect(
      screen.queryByText(
        "前回の回答の結果が分かるまで、本文は書き換えられません。同じ本文でもう一度回答してください。",
      ),
    ).not.toBeInTheDocument();
  });

  it("本文の項目エラーを入力欄へ紐づける", () => {
    renderForm({
      state: failedActionState<void, typeof REPLY_BODY_FIELD>({
        fieldErrors: { [REPLY_BODY_FIELD]: ["本文を入力してください。"] },
      }),
    });

    expect(screen.getByLabelText("回答")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("本文を入力してください。")).toBeVisible();
  });

  it("項目に紐づかない失敗では、入力欄に不正の印を付けない", () => {
    renderForm({ state: failedActionState<void, typeof REPLY_BODY_FIELD>({ formError: "失敗" }) });

    const textarea = screen.getByLabelText("回答");

    expect(textarea).not.toHaveAttribute("aria-invalid");
    expect(textarea).toBeEnabled();
  });

  it("a11y 自動検査に違反しない", async () => {
    const { container } = renderForm();

    expect((await axe(container)).violations).toEqual([]);
  });
});
