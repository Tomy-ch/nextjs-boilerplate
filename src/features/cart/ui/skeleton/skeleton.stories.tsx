import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { CartSkeleton } from "./skeleton";

const meta = {
  title: "Features/Cart/Skeleton",
  component: CartSkeleton,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "カートの待機表示です。実物と同じ段組みで枠を出し、高さは 1 画面ぶん確保して、届いた瞬間に位置が動かないようにします。",
      },
    },
  },
} satisfies Meta<typeof CartSkeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 既定。 */
export const Default: Story = {};
