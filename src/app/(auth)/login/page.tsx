import type { Metadata } from "next";
import { browserAttemptContext, ownedSignInEnabled } from "@/adapters/server/auth/session";

import { LoginView } from "@/features/auth/login-view";
import { readLoginNotice } from "@/features/auth/read-login-notice";
import { toSafeReturnUrl } from "@/model/return-url";
import type { RawSearchParams } from "@/model/search-params";

export const metadata: Metadata = {
  title: "ログイン",
  description: "認証を始めます。資格情報の入力は認証基盤の画面で行われます。",
  robots: { index: false, follow: false },
};

/**
 * 殻に載せるものが無いため、待たずに配れる殻を持たない画面として宣言する
 * （`docs/spec/route/auth/login/page.function.md#what-it-receives`）。
 */
export const instant = false;

/**
 * ログイン。
 *
 * @remarks
 * 検索エンジンに拾わせません（`docs/spec/route/auth/login/page.function.md#search-indexing`）。
 *
 * `searchParams` は `readLoginNotice` / `toSafeReturnUrl` を通した検証済みの値だけを画面へ
 * 渡します（`docs/spec/route/auth/login/page.function.md#what-it-receives`）。
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = await searchParams;
  const { returnUrl } = params;
  const destination = typeof returnUrl === "string" ? toSafeReturnUrl(returnUrl) : undefined;
  const state = await browserAttemptContext();
  const owned =
    state === null
      ? undefined
      : { stage: state.stage === "federation" ? "running" : state.stage, formKey: state.formKey };

  return (
    <LoginView
      returnUrl={destination}
      owned={owned}
      needsPreparation={ownedSignInEnabled() && state === null}
      notice={readLoginNotice(params)}
    />
  );
}
