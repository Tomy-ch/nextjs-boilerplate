import "server-only";

import { getAuthConfig } from "@/config/auth/auth.server";
import { toSignInReturnUrl } from "@/model/return-url";
import { fetchInitialRegistrationStatus } from "../api/registration-status";
import { continueSignIn, startSignIn } from "../api/sign-ins";
import { readSignInForm } from "../http/form-request";
import { SignInRejection } from "../http/sign-in-client";
import { createRandomToken } from "./random-token";
import { readBrowserCookie, storeBoundSession } from "./session";
import {
  beginBrowserAttempt,
  currentSessionBinding,
  readBrowserAttempt,
  resetBrowserAttempt,
  type SessionBinding,
  setChallenge,
  takeChallenge,
} from "./sign-in-attempt";

type SignInResult = Awaited<ReturnType<typeof startSignIn>>;
/**
 * 認証入力を持ち回らずログイン画面へ戻す。
 * @param url - 同一サイトの基準 URL
 * @param returnUrl - 認証後の復帰先
 * @param notice - 画面が解釈できる案内の分類
 * @returns 安全な復帰先と案内だけを含む転送
 */
function loginReply(url: URL, returnUrl?: string, notice?: string): Response {
  const login = new URL("/login", url);
  if (returnUrl !== undefined) login.searchParams.set("returnUrl", toSignInReturnUrl(returnUrl));
  if (notice !== undefined) login.searchParams.set("error", notice);
  return Response.redirect(login, 303);
}
/**
 * 有効な試行だけを追加入力または登録確認へ進める。
 * @param result - GBP が検証した認証応答
 * @param binding - 要求を開始した世代
 * @param url - 同一サイトの基準 URL
 * @param returnUrl - 認証後の復帰先
 * @returns 現在の試行で次に開く画面への転送
 */
async function receiveResult(
  result: SignInResult,
  binding: SessionBinding,
  url: URL,
  returnUrl?: string,
) {
  if (!currentSessionBinding(binding, "running")) return loginReply(url, returnUrl, "expired");
  const expiresAt = new Date(result.expiresAt);
  if (expiresAt.getTime() <= Date.now() || !Number.isFinite(expiresAt.getTime())) {
    resetBrowserAttempt(binding.browser, binding.generation);
    return loginReply(url, returnUrl, "expired");
  }
  if (result.status === "challenge") {
    if (!setChallenge(binding, result.continuation, expiresAt.getTime(), returnUrl)) {
      resetBrowserAttempt(binding.browser, binding.generation);
      return loginReply(url, returnUrl, "expired");
    }
    return loginReply(url);
  }

  const registration = await fetchInitialRegistrationStatus(result.accessToken);
  if (registration === "unavailable") {
    resetBrowserAttempt(binding.browser, binding.generation);
    return loginReply(url, returnUrl, "account-unavailable");
  }
  const destination = toSignInReturnUrl(
    returnUrl ?? (registration === "eligible" ? "/mypage" : "/"),
  );
  const stored = await storeBoundSession(
    {
      source: "owned",
      issuer: result.issuer,
      accessToken: result.accessToken,
      session: {
        userId: result.subject,
        expiresAt,
        role: null,
        attempt: createRandomToken(),
        returnUrl: destination,
        registration,
      },
    },
    binding,
    "running",
  );
  return stored
    ? Response.redirect(new URL("/onboarding", url), 303)
    : loginReply(url, returnUrl, "expired");
}
/**
 * 所有ログインの入力を現在のブラウザ試行へ中継する。
 * @param request - 同一サイトのフォーム送信
 * @returns 入力の再試行、追加入力、登録確認への遷移または不正要求への拒否
 */
export async function relayOwnedSignIn(request: Request): Promise<Response> {
  const config = getAuthConfig();
  if (config.localSignIn == null) return new Response(null, { status: 404 });
  const url = new URL(config.redirectUri);
  if (new URL(request.url).origin !== url.origin || request.headers.get("origin") !== url.origin) {
    return new Response(null, { status: 403 });
  }

  const form = await readSignInForm(request);
  if (typeof form === "number") return new Response(null, { status: form });
  const browser = await readBrowserCookie();
  const current = readBrowserAttempt(browser);
  const key = form.get("formKey");
  const intent = form.get("intent");
  const destination = form.get("returnUrl");
  const returnUrl = destination === null ? undefined : toSignInReturnUrl(destination);
  if (browser === undefined || current === null || key === null || key !== current.formKey) {
    return loginReply(url, returnUrl, "expired");
  }
  if (current.stage === "pending") return Response.redirect(new URL("/onboarding", url), 303);
  if (current.stage === "active") return loginReply(url, returnUrl);
  if ((current.retryAt ?? 0) > Date.now()) return loginReply(url, returnUrl, "wait");

  let binding: SessionBinding | null = null;
  let nextDestination: string | undefined = returnUrl;
  try {
    if (intent === "reset" && form.size === 2) {
      resetBrowserAttempt(browser, current.generation);
      return loginReply(url, current.returnUrl);
    }
    if (intent === "start") {
      const loginId = form.get("loginId");
      const password = form.get("password");
      if (
        loginId === null ||
        password === null ||
        form.size !== (destination === null ? 4 : 5) ||
        loginId.length < 1 ||
        loginId.length > 256 ||
        password.length < 1 ||
        password.length > 256
      ) {
        return loginReply(url, returnUrl, "invalid-input");
      }
      binding = beginBrowserAttempt(browser, "running", key);
      if (binding === null) return loginReply(url, returnUrl, "expired");
      return await receiveResult(
        await startSignIn(binding.generation, loginId, password),
        binding,
        url,
        returnUrl,
      );
    }
    if (intent === "continue" && form.size === 3) {
      const code = form.get("code");
      nextDestination = current.returnUrl;
      if (code === null || !/^[0-9]{6}$/.test(code))
        return loginReply(url, nextDestination, "invalid-input");
      const step = takeChallenge(browser, key);
      if (step === null) return loginReply(url, nextDestination, "expired");
      binding = step.binding;
      return await receiveResult(
        await continueSignIn(binding.generation, step.continuation, code),
        binding,
        url,
        step.returnUrl,
      );
    }
    return new Response(null, { status: 400 });
  } catch (err) {
    const rejection = err instanceof SignInRejection ? err : null;
    if (binding !== null)
      resetBrowserAttempt(binding.browser, binding.generation, rejection?.retryAt);
    return loginReply(url, nextDestination, rejection?.reason ?? "unavailable");
  }
}
