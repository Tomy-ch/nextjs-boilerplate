import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import Link from "next/link";
import { fireEvent, userEvent, within } from "storybook/test";
import { Button } from "@/components/design-system/action/button/button";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/design-system/navigation/breadcrumb/breadcrumb";
import { AdminShell } from "@/components/shell/admin-shell/admin-shell";
import { ContentContainer } from "@/components/shell/content-container/content-container";
import {
  PageHeader,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@/components/shell/page-header/page-header";
import { ErrorKind } from "@/errors/error-kind";
import { failedActionState, idleActionState, succeededActionState } from "@/model/action-state";
import { neverSettlingAction } from "~catalog/lib/pending-action";
import { ADMIN_CAMPAIGN_LIST_PATH } from "../../paths";
import type { BulkIssueAction, BulkIssueState } from "./form-state";
import { BulkIssueView } from "./view";

const BULK_ISSUE_PATH = "/admin/coupons/bulk-issue";
const RESULT = {
  issuedAt: "2026-12-07T03:00:00Z",
  expiresAt: "2030-12-31T23:00:00Z",
  recipientCount: 1204,
  issuedCouponCount: 1204,
};

/** まだ送信していない状態を返す。 */
const idle = () => Promise.resolve<BulkIssueState>(idleActionState());
const idleAction: BulkIssueAction = idle;
/** 送信中を表示し続ける Action を返す。 */
const pending = () => neverSettlingAction().then(idle);
/** 指定した送信結果を返す Action を作る。
 * @param state - カタログで表示する結果
 * @returns 結果を返す Action
 */
const returning = (state: BulkIssueState) => () => Promise.resolve(state);

/**
 * 初回の送信と送り直しで、違う結果を返す送信先を作る。
 *
 * @param first - 初回の送信に返す結果
 * @param resent - 失敗の後の送り直しに返す結果
 * @returns 送信先
 */
function returningInOrder(first: BulkIssueState, resent: BulkIssueState) {
  return (previous: BulkIssueState) =>
    Promise.resolve(previous.status === "error" ? resent : first);
}

/** 管理画面の外枠の中に story を表示する。
 * @param Story - 表示する画面
 */
function withPageFrame(Story: () => React.ReactElement) {
  return (
    <AdminShell
      breadcrumb={
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Link href={ADMIN_CAMPAIGN_LIST_PATH}>販促</Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>クーポン一括発行</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      }
      consoleName="管理"
      headerActions={
        <Button asChild size="sm" variant="outline">
          <Link href="/products">ユーザー画面へ</Link>
        </Button>
      }
      homeHref="/admin"
      navGroups={[{ label: "販促", items: [{ href: BULK_ISSUE_PATH, label: "クーポン一括発行" }] }]}
      siteHref="/"
      siteName="nextjs-boilerplate"
    >
      <ContentContainer className="py-8">
        <PageHeader>
          <div>
            <PageHeaderTitle>クーポン一括発行</PageHeaderTitle>
            <PageHeaderDescription>
              退会していない全利用者へ、同じ内容の販促クーポンを発行します。
            </PageHeaderDescription>
          </div>
        </PageHeader>
        <Story />
      </ContentContainer>
    </AdminShell>
  );
}

/** 正しい一括発行の条件を入れ、確認を開く。
 * @param canvasElement - story の画面
 */
async function openConfirmation(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByLabelText("定額"));
  await userEvent.type(canvas.getByLabelText(/値引き額/), "5.00");
  await userEvent.click(canvas.getByLabelText("全商品"));
  fireEvent.change(canvas.getByLabelText("有効期限"), {
    target: { value: "2030-12-31T23:00" },
  });
  await userEvent.click(canvas.getByRole("button", { name: "内容を確認する" }));
  await within(document.body).findByRole("alertdialog");
}

/** 全商品を対象にした確認から送信する。
 * @param canvasElement - story の画面
 */
async function submit(canvasElement: HTMLElement) {
  await openConfirmation(canvasElement);
  const dialog = await within(document.body).findByRole("alertdialog");
  await userEvent.click(within(dialog).getByRole("button", { name: "全員へ発行する" }));
}

/** カテゴリを対象にした確認から送信する。
 * @param canvasElement - story の画面
 */
async function submitCategory(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByLabelText("定額"));
  await userEvent.type(canvas.getByLabelText(/値引き額/), "5.00");
  await userEvent.click(canvas.getByLabelText("特定のカテゴリ"));
  await userEvent.selectOptions(
    canvas.getByRole("combobox", { name: "カテゴリ" }),
    "0195f0c2-0000-7000-9000-0000000000c1",
  );
  fireEvent.change(canvas.getByLabelText("有効期限"), { target: { value: "2030-12-31T23:00" } });
  await userEvent.click(canvas.getByRole("button", { name: "内容を確認する" }));
  const dialog = await within(document.body).findByRole("alertdialog");
  await userEvent.click(within(dialog).getByRole("button", { name: "全員へ発行する" }));
}

const meta = {
  title: "Page/Admin/Coupons/BulkIssue",
  component: BulkIssueView,
  parameters: {
    layout: "fullscreen",
    nextjs: { navigation: { pathname: BULK_ISSUE_PATH } },
    docs: {
      story: { inline: false, iframeHeight: 1100 },
      description: {
        component:
          "退会していない全利用者へ、同じ内容のクーポンを 1 枚ずつ発行する画面です。canvas では実際の発行は起きません。",
      },
    },
  },
  decorators: [withPageFrame],
  args: { categoryOptions: [], issueAction: idleAction },
} satisfies Meta<typeof BulkIssueView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Mobile: Story = {
  globals: { viewport: { value: "mobile2", isRotated: false } },
};

export const Confirming: Story = {
  play: async ({ canvasElement }) => openConfirmation(canvasElement),
};

export const Submitting: Story = {
  args: { issueAction: pending },
  play: async ({ canvasElement }) => submit(canvasElement),
};

export const Issued: Story = {
  args: { issueAction: returning(succeededActionState(RESULT)) },
  play: async ({ canvasElement }) => submit(canvasElement),
};

export const NoRecipients: Story = {
  args: {
    issueAction: returning(
      succeededActionState({ ...RESULT, recipientCount: 0, issuedCouponCount: 0 }),
    ),
  },
  play: async ({ canvasElement }) => submit(canvasElement),
};

export const TooManyRecipients: Story = {
  args: {
    issueAction: returning(
      failedActionState({
        formError: "受給対象の利用者が一括発行の上限を超えています。発行は行われていません。",
        kind: ErrorKind.CONFLICT,
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    await submit(canvasElement);
    const dialog = await within(document.body).findByRole("alertdialog");
    await within(dialog).findByText(/受給対象の利用者が一括発行の上限を超えています/);
    within(dialog).getByRole("button", { name: "全員へ発行する" }).focus();
  },
};

export const ScopeMissing: Story = {
  args: {
    categoryOptions: [{ label: "家電", value: "0195f0c2-0000-7000-9000-0000000000c1" }],
    issueAction: returning(
      failedActionState({
        formError: null,
        fieldErrors: {
          scopeCategoryId: ["対象のカテゴリが見つかりませんでした。クーポンは発行されていません。"],
        },
        kind: ErrorKind.NOT_FOUND,
      }),
    ),
  },
  play: async ({ canvasElement }) => submitCategory(canvasElement),
};

export const InvalidExpiration: Story = {
  args: {
    issueAction: returning(
      failedActionState({
        formError: null,
        fieldErrors: { expiresAt: ["有効期限は受け付けられませんでした。入力し直してください。"] },
        kind: ErrorKind.VALIDATION,
      }),
    ),
  },
  play: async ({ canvasElement }) => submit(canvasElement),
};

export const Unavailable: Story = {
  args: {
    issueAction: returning(
      failedActionState({
        formError: "ただいま処理できません。時間をおいてもう一度お試しください。",
        kind: ErrorKind.UNAVAILABLE,
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    await submit(canvasElement);
    const dialog = await within(document.body).findByRole("alertdialog");
    await within(dialog).findByText(/ただいま処理できません/);
    within(dialog).getByRole("button", { name: "全員へ発行する" }).focus();
  },
};

/** 結果が分からないまま送り直し、409 が返った状態。前回が処理中の場合とどちらとも読める文言を出す。 */
export const ResendConflicted: Story = {
  args: {
    issueAction: returningInOrder(
      failedActionState({
        formError: "ただいま処理できません。時間をおいてもう一度お試しください。",
        kind: ErrorKind.UNAVAILABLE,
      }),
      failedActionState({
        formError: "受給対象の利用者が一括発行の上限を超えています。発行は行われていません。",
        kind: ErrorKind.CONFLICT,
      }),
    ),
  },
  globals: { viewport: { value: "desktop", isRotated: false } },
  play: async ({ canvasElement }) => {
    await submit(canvasElement);
    const dialog = await within(document.body).findByRole("alertdialog");
    await within(dialog).findByText(/ただいま処理できません/);
    await userEvent.click(within(dialog).getByRole("button", { name: "全員へ発行する" }));
    await within(dialog).findByText(/前回の発行がまだ処理中か/);
    within(dialog).getByRole("button", { name: "全員へ発行する" }).focus();
  },
};
