import { getSessionResolver } from "@/adapters/server/auth/resolver";
import {
  browserAttemptContext,
  matchesLocalAuthOrigin,
  ownedSignInEnabled,
  prepareBrowserAttempt,
  storeTransaction,
} from "@/adapters/server/auth/session";
import { beginBrowserAttempt, currentSessionBinding } from "@/adapters/server/auth/sign-in-attempt";
import { unavailableLoginPath } from "@/features/auth/facade/login-notice";
import { toSignInReturnUrl } from "@/model/return-url";

/**
 * 所有ログインが有効なブラウザで連携ログインの開始条件を確認する。
 * @param request - 連携ログインの開始要求
 * @param url - 開始要求の URL
 * @param login - 準備後や試行切れのときに戻す画面
 * @returns 開始した試行、または連携先への遷移を止める応答
 */
async function prepareFederation(request: Request, url: URL, login: URL) {
  if (!matchesLocalAuthOrigin(request) || request.headers.get("sec-fetch-site") === "cross-site") {
    return new Response(null, { status: 403 });
  }
  const browser = await prepareBrowserAttempt();
  if (browser === null) return new Response(null, { status: 503 });
  if (url.searchParams.get("prepare") === "1") return Response.redirect(login, 302);
  const state = await browserAttemptContext();
  if (state?.stage === "pending") return Response.redirect(new URL("/onboarding", url), 302);
  const key = url.searchParams.get("formKey");
  if (key === null) return Response.redirect(login, 302);
  return beginBrowserAttempt(browser, "federation", key) ?? Response.redirect(login, 302);
}

/**
 * 認可要求を組み立て、IdP へ送り出す。
 *
 * @remarks
 * 認可要求の組み立てと一時状態の保管を画面側に置くと、client のコードが PKCE の検証子に
 * 触れることになります。だから画面が持つのは「ここへ送る」だけです。
 *
 * 送り先が借り物の画面になるのは、既定の Resolver が federation の経路を採っているためです。
 * 所有画面へ移す形では、資格情報を受け取るのが `/login` になり、ここは中継する側へ変わります。
 *
 * 復帰先は認可の開始時に検証してから一時状態へ渡します。コールバックはその状態から復帰先を読み直し、
 * 遷移を返す直前にも検証します（`../callback/route.ts`）。
 */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const suppliedReturnUrl = url.searchParams.get("returnUrl");
  const returnUrl = toSignInReturnUrl(suppliedReturnUrl);

  const login = new URL("/login", request.url);
  if (suppliedReturnUrl !== null) login.searchParams.set("returnUrl", returnUrl);
  const binding = ownedSignInEnabled() ? await prepareFederation(request, url, login) : undefined;
  if (binding instanceof Response) return binding;

  try {
    const { authorizationUrl, transaction } =
      await getSessionResolver().startAuthorization(returnUrl);

    if (binding !== undefined && !currentSessionBinding(binding, "federation"))
      return Response.redirect(login, 302);
    await storeTransaction({
      ...transaction,
      hasReturnUrl: suppliedReturnUrl !== null,
      ...(binding === undefined ? {} : { binding }),
    });

    return Response.redirect(authorizationUrl, 302);
  } catch {
    // 認可要求の組み立てと一時状態の保管のどちらが落ちても、認証は始まっていない。
    // ここで例外を外へ出すと利用者には本文の無い 500 だけが残り、戻る手段が無くなるので、
    // 始めた場所へ返して再試行させる。
    return Response.redirect(new URL(unavailableLoginPath(returnUrl), request.url), 302);
  }
}

export { relayOwnedSignIn as POST } from "@/adapters/server/auth/owned-sign-in"; // sample:line
