import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isDevelopmentAccessAllowed } from "@/adapters/server/auth/development-access";
import { verifyRegistrationSession, verifySession } from "@/adapters/server/auth/session";
import { ContentContainer } from "@/components/shell/content-container/content-container";
import {
  PageHeader,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@/components/shell/page-header/page-header";
import { getApiConfig } from "@/config/api/api.server";
import { getAuthConfig } from "@/config/auth/auth.server";
import { RETURN_URL_PARAM, STATE_PARAM } from "@/features/dev-session/paths";
import { readAuthorizeError } from "@/features/dev-session/read-authorize-error";
import { DevSessionView } from "@/features/dev-session/view";
import { toSafeReturnUrl } from "@/model/return-url";
import type { RawSearchParams } from "@/model/search-params";

import { discardDevSessionAction, issueDevSessionAction } from "./actions";

export const metadata: Metadata = {
  title: "開発用 session",
  robots: { index: false, follow: false },
};

/**
 * 待たずに配れる殻を持たない画面として宣言する。
 *
 * @remarks
 * 開発でしか build に含まれない面です（`next.config.ts` の `pageExtensions`）。実環境の配信に
 * 現れないので、殻と穴へ割く手間に見合いません。
 */
export const instant = false;

/**
 * 開発用 session の発行。
 *
 * @remarks
 * **開発と CI でだけ開きます。** それ以外の環境では `not-found` になり、面ごと存在しません。
 * 403 にしないのは、存在を知らせないほうが設定を誤ったまま公開したときの被害が小さいためです。
 *
 * 画面を並べる route group の外に置きます。利用者向けの導線とは別物で、header の nav に並べる
 * ものでもないためです。**そのぶん `main` はこの画面が自分で置きます**
 * （[README](../../README.md)）。
 *
 * **session の読み取りと送信先をここが持ちます。** `adapters/server/auth` へ触れてよいのは app 層で
 * （`architecture.ts` の `adapters-auth`）、画面の側は受け取った値と送信先を使うだけです。
 *
 * 戻り先の安全性は `toSafeReturnUrl`（`model/return-url.ts`）が持ちます。
 *
 * 要求と応答を対応づける値は**検証しません**。載っているかどうかだけを見て、そのまま送信へ渡します。
 * 正しさを判定するのは `/api/auth/callback` が復元する一時状態との突合であり、ここで別に判定すると
 * 判定が 2 か所に分かれます。
 *
 * **認可 endpoint が戻した理由は、対応づける値と一緒にして渡します。** 理由が立つのはその値がある
 * ときだけなので、別々に渡すと到達し得ない組み合わせが呼び出しの側に現れます。宣言に無い値を
 * 案内しないことは `readAuthorizeError` が引き受けます。
 */
export default async function DevSessionPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  if (!(await isDevelopmentAccessAllowed())) {
    notFound();
  }

  const params = await searchParams;
  const returnUrl = params[RETURN_URL_PARAM];
  const state = params[STATE_PARAM];
  const session = (await verifySession()) ?? (await verifyRegistrationSession());

  return (
    <main>
      <ContentContainer className="py-8">
        <PageHeader>
          <div>
            <PageHeaderTitle>開発用 session</PageHeaderTitle>
            <PageHeaderDescription>
              IdP を通さずに session を発行します。この画面は開発と CI でだけ開きます。
            </PageHeaderDescription>
          </div>
        </PageHeader>
        <DevSessionView
          authorization={
            typeof state === "string" ? { state, notice: readAuthorizeError(params) } : null
          }
          connectsLiveApi={getApiConfig().mode === "live"}
          defaultIssuer={getAuthConfig().issuer}
          discardAction={discardDevSessionAction}
          issueAction={issueDevSessionAction}
          returnUrl={toSafeReturnUrl(typeof returnUrl === "string" ? returnUrl : undefined)}
          session={
            session === null
              ? null
              : { userId: session.userId, role: session.role, expiresAt: session.expiresAt }
          }
        />
      </ContentContainer>
    </main>
  );
}
