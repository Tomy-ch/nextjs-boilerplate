import "server-only";

import { getAuthConfig } from "@/config/auth/auth.server";
import { getHttpConfig } from "@/config/http/http.server";
import { createHttpClient, type UserScopedHttpClient } from "./request";
import { retryAfterDelayMs } from "./retry-policy";
import { createSignInTransport } from "./sign-in-transport";

type SignInRejectionReason = "invalid-input" | "rejected" | "expired" | "wait";

export class SignInRejection extends Error {
  readonly reason: SignInRejectionReason;
  readonly retryAt: number | undefined;

  constructor(reason: SignInRejectionReason, retryAt?: number) {
    super("認証要求を続けられません");
    this.reason = reason;
    this.retryAt = retryAt;
  }
}

let client: UserScopedHttpClient | undefined;
/**
 * GBP のローカル認証だけに使う接続口を返す。
 * @returns 通常の業務 API と接続先や遮断状態を共有しない HTTP クライアント
 */
export function getSignInClient(): UserScopedHttpClient {
  const config = getAuthConfig().localSignIn;
  if (config == null) {
    throw new Error("所有ログインは未構成です");
  }

  client ??= createHttpClient({
    scope: "user-scoped",
    baseUrl: config.origin,
    maxUrlBytes: getHttpConfig().maxUrlBytes,
    fetchImpl: createSignInTransport(config),
    classifyRejectedResponse(response) {
      switch (response.status) {
        case 400:
        case 413:
          return new SignInRejection("invalid-input");
        case 401:
          return new SignInRejection("rejected");
        case 410:
          return new SignInRejection("expired");
        case 429: {
          const now = Date.now();
          const requested = retryAfterDelayMs(response.headers.get("retry-after"), now);
          const delay = requested !== null && Number.isFinite(requested) ? requested : 1_000;
          return new SignInRejection("wait", Math.min(now + delay, Number.MAX_SAFE_INTEGER));
        }
        default:
          return undefined;
      }
    },
  });
  return client;
}
