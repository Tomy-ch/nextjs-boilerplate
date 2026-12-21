import { Button } from "@/components/design-system/action/button/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/design-system/display/card/card";
import { Input } from "@/components/design-system/form/input/input";
import { Label } from "@/components/design-system/form/label/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/design-system/status/alert/alert";
import type { SafeReturnUrl } from "@/model/return-url";
import { withScreenSpan } from "@/observability/render-span";

import { LOGIN_NOTICE, type LoginNotice } from "./facade/login-notice";

/** 理由ごとの案内。 */
const NOTICE_TEXT = {
  [LOGIN_NOTICE.UNAVAILABLE]: {
    title: "認証を始められませんでした",
    description: "認証基盤へ接続できませんでした。しばらく待ってから、もう一度お試しください。",
  },
  [LOGIN_NOTICE.REJECTED]: {
    title: "ログインできませんでした",
    description: "入力を確認して、もう一度ログインしてください。",
  },
  [LOGIN_NOTICE.EXPIRED]: {
    title: "ログインの有効期限が切れました",
    description: "最初からログインし直してください。",
  },
  [LOGIN_NOTICE.WAIT]: {
    title: "時間を置いてお試しください",
    description: "しばらく待ってから、新しくログインを始めてください。",
  },
  [LOGIN_NOTICE.INVALID_INPUT]: {
    title: "入力を確認してください",
    description: "必要な項目を入力してください。",
  },
  [LOGIN_NOTICE.ACCOUNT_UNAVAILABLE]: {
    title: "このアカウントは利用できません",
    description: "利用できるアカウントでログインしてください。",
  },
} as const satisfies Readonly<Record<LoginNotice, { title: string; description: string }>>;

/**
 * 画面の説明。折り返しが半角空白として描かれないよう、1 つの文字列へ結合して渡す。
 *
 * @remarks
 * JSX の本文へ直に書くと、和文では語の途中に空白が入って見えます。
 */
const DESCRIPTION = [
  "操作を続けるには認証が必要です。",
  "認証はこのアプリの外にある認証基盤で行い、済むと元の操作に戻ります。",
  "この画面ではアカウントを作りません。初めての方も、まず認証を済ませてください。",
].join("");

/** `LoginView` の props。 */
export type LoginViewProps = {
  /**
   * 認証後に戻る先。
   *
   * @remarks
   * この画面は受け取った値をそのまま送り出すだけで、妥当性は判断しません。検証済みで
   * あることは型が示します（`toSafeReturnUrl`）。
   */
  returnUrl?: SafeReturnUrl;
  /**
   * この画面へ戻された理由。無ければ null。
   *
   * @remarks
   * 判断済みの分類だけを受け取ります。URL に載っていた文字列をそのまま渡すと、この画面が
   * 検証の場所になります（検証は route segment が持ちます）。
   */
  notice: LoginNotice | null;
  needsPreparation?: boolean;
  owned?: {
    readonly stage: "idle" | "totp" | "running" | "pending" | "active";
    readonly formKey: string;
  };
};

/**
 * 現在の認証段階に合う画面の説明を選ぶ。
 * @param owned - 所有ログインの段階とフォーム識別子
 * @returns ログイン画面の説明
 */
function loginDescription(owned: LoginViewProps["owned"]) {
  if (owned === undefined) return DESCRIPTION;
  if (owned.stage === "totp") return "認証アプリの6桁のコードを入力してください。";
  if (owned.stage === "active" || owned.stage === "pending") {
    return "このブラウザにログイン情報が残っています。";
  }
  return "ログイン ID とパスワードを入力してください。";
}

/**
 * 入力できる段階で、ログイン資格情報または認証コードのフォームを表示する。
 */
function OwnedCredentialsForm({ owned, returnUrl }: Pick<LoginViewProps, "owned" | "returnUrl">) {
  if (owned?.stage !== "idle" && owned?.stage !== "totp") return null;
  const isChallenge = owned.stage === "totp";
  return (
    <form action="/api/auth/login" method="post" className="space-y-4">
      <input type="hidden" name="formKey" value={owned.formKey} />
      <input type="hidden" name="intent" value={isChallenge ? "continue" : "start"} />
      {isChallenge ? (
        <Label className="flex flex-col items-stretch gap-2">
          認証コード
          <Input
            name="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
          />
        </Label>
      ) : (
        <>
          {returnUrl === undefined ? null : (
            <input type="hidden" name="returnUrl" value={returnUrl} />
          )}
          <Label className="flex flex-col items-stretch gap-2">
            ログイン ID
            <Input name="loginId" autoComplete="username" maxLength={256} required />
          </Label>
          <Label className="flex flex-col items-stretch gap-2">
            パスワード
            <Input
              name="password"
              type="password"
              autoComplete="current-password"
              maxLength={256}
              required
            />
          </Label>
        </>
      )}
      <Button type="submit" className="w-full">
        {isChallenge ? "確認する" : "ログインする"}
      </Button>
    </form>
  );
}

/**
 * 連携ログインまたはその準備を開始できるときにフォームを表示する。
 */
function FederationForm({
  owned,
  returnUrl,
  needsPreparation,
}: Pick<LoginViewProps, "owned" | "returnUrl" | "needsPreparation">) {
  if (!needsPreparation && owned !== undefined && owned.stage !== "idle") return null;
  const federationLabel = owned === undefined ? "ログインへ進む" : "連携先でログインする";
  const label = needsPreparation ? "ログインを始める" : federationLabel;
  return (
    <form action="/api/auth/login" method="get">
      {needsPreparation ? <input name="prepare" type="hidden" value="1" /> : null}
      {owned === undefined ? null : <input name="formKey" type="hidden" value={owned.formKey} />}
      {returnUrl === undefined ? null : <input type="hidden" name="returnUrl" value={returnUrl} />}
      <Button type="submit" className="w-full">
        {label}
      </Button>
    </form>
  );
}

/**
 * 現在の認証段階に必要な入力と操作を表示する。
 *
 * @remarks
 * 所有ログインの入力と連携先へ進む操作は、どちらも同一サイトの入口に送ります。
 *
 * 説明と案内の文言の方針は[画面要件](../../../docs/spec/route/auth/login/page.screen.md)。
 *
 * リンクではなく form にしてあります。認証の開始は状態を作る操作（一時状態の cookie を置く）で
 * あり、リンクにすると prefetch や先読みで**利用者が押していないのに始まります**。同じ理由で
 * `next/link` も使いません。
 *
 * **面の見出しを `h1` として描きます。** `CardTitle` は見た目だけを持つので、文書構造上の見出しは
 * 呼び出し元が子として渡します。この画面は `PageHeader` を持たないため、ここが唯一の h1 です。
 */
export const LoginView = withScreenSpan(
  "features/auth/login-view",
  ({ returnUrl, notice, owned, needsPreparation }: LoginViewProps) => (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-12">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>
            <h1>ログイン</h1>
          </CardTitle>
          <CardDescription>{loginDescription(owned)}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {notice === null ? null : (
            <Alert variant="destructive">
              <AlertTitle>{NOTICE_TEXT[notice].title}</AlertTitle>
              <AlertDescription>
                <p>{NOTICE_TEXT[notice].description}</p>
              </AlertDescription>
            </Alert>
          )}
          <OwnedCredentialsForm owned={owned} returnUrl={returnUrl} />
          {owned?.stage === "running" || owned?.stage === "totp" ? (
            <form action="/api/auth/login" method="post">
              <input type="hidden" name="formKey" value={owned.formKey} />
              <input type="hidden" name="intent" value="reset" />
              <Button type="submit" className="w-full" variant="outline">
                最初からやり直す
              </Button>
            </form>
          ) : null}
          {owned?.stage === "pending" || owned?.stage === "active" ? (
            <>
              <form
                action={owned.stage === "pending" ? "/onboarding" : (returnUrl ?? "/mypage")}
                method="get"
              >
                <Button type="submit" className="w-full">
                  続ける
                </Button>
              </form>
              <form action="/api/auth/logout" method="post">
                <input type="hidden" name="formKey" value={owned.formKey} />
                <Button type="submit" className="w-full" variant="outline">
                  ログアウトする
                </Button>
              </form>
            </>
          ) : null}
          <FederationForm owned={owned} returnUrl={returnUrl} needsPreparation={needsPreparation} />
        </CardContent>
      </Card>
    </div>
  ),
);
