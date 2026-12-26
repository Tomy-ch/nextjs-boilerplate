import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { type ComponentProps, useActionState } from "react";
import { userEvent, within } from "storybook/test";

import { failedActionState, idleActionState } from "@/model/action-state";

import { REPLY_BODY_FIELD } from "../../../form-names";
import { ADMIN_INQUIRY_ID } from "../../../inquiries.fixture";
import { AdminInquiryReplyForm } from "./reply-form";

const IDEMPOTENCY_KEY = "00000000-0000-4000-8000-000000000001";

/**
 * 送信を `useActionState` につないだ AdminInquiryReplyForm を描く。
 *
 * @param props - AdminInquiryReplyForm の props。`action` は使わず、送信はすぐに終わる
 * @returns 続けて送信できる送信欄
 */
function Connected(props: ComponentProps<typeof AdminInquiryReplyForm>) {
  const [, dispatch, pending] = useActionState<null, FormData>(() => Promise.resolve(null), null);

  return <AdminInquiryReplyForm {...props} action={dispatch} pending={props.pending || pending} />;
}

const meta = {
  title: "Features/Admin/Inquiries/Detail/ReplyForm",
  component: AdminInquiryReplyForm,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component: [
          "回答の入力欄です。書きかけはこの部品が持ち、**成立したときだけ片付けます**。",
          "`⌘Enter` での送信は持ちません —— 運営の回答は書き上げてから送るもので、打ち終わりが",
          "そのまま送信になると書きかけが利用者へ届きます。",
        ].join(""),
      },
    },
  },
  render: (args) => <Connected {...args} />,
  args: {
    action: () => {},
    idempotencyKey: IDEMPOTENCY_KEY,
    keyRef: () => undefined,
    inquiryId: ADMIN_INQUIRY_ID,
    outcomeOpen: false,
    pending: false,
    state: idleActionState(),
  },
} satisfies Meta<typeof AdminInquiryReplyForm>;

export default meta;
type Story = StoryObj<typeof meta>;

/** まだ何も打っていない状態。 */
export const Default: Story = {};

/** 空のまま押した。送らずに、入力を促す文言を入力欄に紐づけて出す。 */
export const EmptySubmitted: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "回答する" }));
  },
};

/** 送信中。二重に送れないよう操作を閉じる。 */
export const Pending: Story = { args: { pending: true } };

/** 前回の回答の結果が分からないあいだ。本文を書き換えさせず、理由を欄に結ぶ。 */
export const OutcomeOpen: Story = { args: { outcomeOpen: true } };

/** 本文が契約を通らなかった状態。項目に文言が付く。 */
export const Invalid: Story = {
  args: {
    state: failedActionState({
      fieldErrors: { [REPLY_BODY_FIELD]: ["回答を入力してください。"] },
    }),
  },
};
