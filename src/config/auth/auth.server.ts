import "server-only";

import { getEnvironment } from "../environment";
import type { AuthEnvironment, AuthMode, LocalSignInConfig } from "./auth.schema";

class AuthConfig {
  readonly #mode: AuthMode;
  readonly #issuer: string;
  readonly #clientId: string;
  readonly #redirectUri: string;
  readonly #scopes: string;
  readonly #sessionSecret: string;
  readonly #localSignIn: LocalSignInConfig | null;

  private constructor(
    mode: AuthMode,
    issuer: string,
    clientId: string,
    redirectUri: string,
    scopes: string,
    sessionSecret: string,
    localSignIn: LocalSignInConfig | null,
  ) {
    this.#mode = mode;
    this.#issuer = issuer;
    this.#clientId = clientId;
    this.#redirectUri = redirectUri;
    this.#scopes = scopes;
    this.#sessionSecret = sessionSecret;
    this.#localSignIn = localSignIn;
  }

  /**
   * 検証済み ENV から production singleton を組み立てる。
   *
   * @param values - 検証済みの auth 用 ENV
   * @returns 組み立てた {@link AuthConfig}
   */
  static fromValues(values: AuthEnvironment): AuthConfig {
    const origin = values.AUTH_LOCAL_SIGN_IN_ORIGIN;
    const caFile = values.AUTH_LOCAL_SIGN_IN_CA_FILE;
    const keyFile = values.AUTH_LOCAL_SIGN_IN_KEY_FILE;
    return new AuthConfig(
      values.AUTH_MODE,
      values.AUTH_ISSUER,
      values.AUTH_CLIENT_ID,
      values.AUTH_REDIRECT_URI,
      values.AUTH_SCOPES,
      values.AUTH_SESSION_SECRET,
      origin && caFile && keyFile ? { origin: new URL(origin).origin, caFile, keyFile } : null,
    );
  }

  /**
   * 認可の開始先。
   *
   * @remarks
   * `dev` でも、開発専用の口が閉じている環境では既定 Resolver が選ばれます。判定を併せる側は
   * `adapters/server/auth/resolver.ts` です。
   *
   * @returns 認可の開始先
   */
  get mode(): AuthMode {
    return this.#mode;
  }

  /**
   * OIDC Discovery の起点となる issuer。
   *
   * @returns issuer の URL
   */
  get issuer(): string {
    return this.#issuer;
  }

  /**
   * Authorization Code + PKCE の public client ID。
   *
   * @returns public client ID
   */
  get clientId(): string {
    return this.#clientId;
  }

  /**
   * IdP 登録値と完全一致させる callback URL。
   *
   * @returns callback URL
   */
  get redirectUri(): string {
    return this.#redirectUri;
  }

  /**
   * 認可リクエストに渡す space-delimited scope。
   *
   * @returns scope 文字列
   */
  get scopes(): string {
    return this.#scopes;
  }

  /**
   * BFF session cookie を保護する server 専用の秘密値。
   *
   * @returns session secret
   */
  get sessionSecret(): string {
    return this.#sessionSecret;
  }

  get localSignIn(): LocalSignInConfig | null {
    return this.#localSignIn;
  }
}

let authConfig: AuthConfig | undefined;

/**
 * 認証 adapter が利用する、プロセス内で不変な singleton を返す。
 *
 * @returns {@link AuthConfig} の singleton
 */
export const getAuthConfig = (): AuthConfig => {
  authConfig ??= AuthConfig.fromValues(getEnvironment());
  return authConfig;
};
