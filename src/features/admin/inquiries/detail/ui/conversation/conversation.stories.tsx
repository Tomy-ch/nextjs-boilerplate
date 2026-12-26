import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { userEvent, within } from "storybook/test";

import { ErrorKind } from "@/errors/error-kind";
import { failedActionState, idleActionState } from "@/model/action-state";

import { ADMIN_INQUIRY_HISTORY, ADMIN_INQUIRY_ID } from "../../../inquiries.fixture";
import { AdminInquiryConversation } from "./conversation";

const meta = {
  title: "Features/Admin/Inquiries/Detail/Conversation",
  component: AdminInquiryConversation,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component: [
          "運営から見たやり取りと、回答の送信です。受信の状態・やり取りの枠・回答欄を縦に並べ、",
          "与えられた高さを分け合います。**会話そのものは購読しません** —— 更新フィードが開いている",
          "1 件の更新を伝えたときに正本を取り直します。",
          "**カタログは購読先を持ちません**（[msw のハンドラ](../../../../.storybook/msw/handlers.ts)）。",
        ].join(""),
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="flex h-[640px] flex-col">
        <Story />
      </div>
    ),
  ],
  args: {
    history: ADMIN_INQUIRY_HISTORY,
    inquiryId: ADMIN_INQUIRY_ID,
    replyAction: async () => idleActionState<void, "body">(),
  },
} satisfies Meta<typeof AdminInquiryConversation>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 利用者と運営のやり取りが並ぶ。 */
export const Default: Story = {};

/** 回答を送り、応答を待っている状態。送った本文は、応答が返るまで書き換えられない。 */
export const Replying: Story = {
  args: { replyAction: () => new Promise(() => {}) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.type(canvas.getByLabelText("回答"), "承知しました。");
    await userEvent.click(canvas.getByRole("button", { name: "回答する" }));
    await canvas.findByRole("button", { name: "送信中" });
  },
};

/** 応答が返らず、回答が届いたか分からない状態。見出しは失敗と言い切らず、本文は書き換えられない。 */
export const OutcomeOpen: Story = {
  args: {
    replyAction: () =>
      Promise.resolve(
        failedActionState<void, "body">({
          formError: "ただいま処理できません。時間をおいてもう一度お試しください。",
          kind: ErrorKind.UNAVAILABLE,
        }),
      ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.type(canvas.getByLabelText("回答"), "承知しました。");
    await userEvent.click(canvas.getByRole("button", { name: "回答する" }));
    await canvas.findByText("結果を確認できませんでした");
  },
};
