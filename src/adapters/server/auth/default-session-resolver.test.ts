import { createHash } from "node:crypto";
import { EncryptJWT, exportJWK, generateKeyPair, type JWK, SignJWT } from "jose";
import { beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
import { createAppError, findAppError } from "@/errors/app-error";
import { ErrorKind } from "@/errors/error-kind";
import { SESSION_ROLE, type SessionRole } from "@/model/session";
import {
  createDefaultSessionResolver,
  type DefaultSessionResolverDeps,
} from "./default-session-resolver";
import { deriveSealKey, SEAL_HEADER } from "./seal-key";
import type { AuthorizationRecord } from "./session-resolver";

const issuer = "https://idp.example.test";
const clientId = "boilerplate-client";
const redirectUri = "http://localhost:3000/api/auth/callback";
const sessionSecret = "local-development-session-secret-change-before-production";
const nowMs = Date.UTC(2026, 7, 14, 0, 0, 0);

const discovery = {
  issuer,
  authorization_endpoint: `${issuer}/oidc/authorize`,
  token_endpoint: `${issuer}/oidc/token`,
  jwks_uri: `${issuer}/oidc/jwks`,
  end_session_endpoint: `${issuer}/oidc/logout`,
};

let signingKey: CryptoKey;
let otherKey: CryptoKey;
let publicJwk: JWK;

beforeAll(async () => {
  const pair = await generateKeyPair("RS256", { extractable: true });
  const other = await generateKeyPair("RS256", { extractable: true });

  signingKey = pair.privateKey;
  otherKey = other.privateKey;
  publicJwk = await exportJWK(pair.publicKey);
});

const ownedPayload = {
  role: SESSION_ROLE.user,
  accessToken: "access-token",
  source: "owned",
  issuer,
  binding: { browser: "browser-reference", generation: "current-generation" },
};
const federatedPayload = {
  role: SESSION_ROLE.user,
  accessToken: "access-token",
  source: "federation",
  idToken: "id-token",
};

async function sealPayload(payload: Readonly<Record<string, unknown>>): Promise<string> {
  return new EncryptJWT(payload)
    .setProtectedHeader(SEAL_HEADER)
    .setSubject("user-1")
    .setExpirationTime(Math.floor(nowMs / 1000) + 60)
    .encrypt(await deriveSealKey(sessionSecret));
}

/** 失敗の分類を取り出す。分類の付かない失敗は undefined になる。 */
async function kindOf(run: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await run();
  } catch (error) {
    return findAppError(error)?.kind;
  }

  return undefined;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function issueIdToken(
  claims: Readonly<Record<string, unknown>>,
  key: CryptoKey = signingKey,
  withExpiry = true,
): Promise<string> {
  const signed = new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256", kid: "test-key" })
    .setIssuedAt(Math.floor(nowMs / 1000));
  // 発行元・宛先・失効時刻を claims で渡された場合はそちらを使う。検証で落ちる経路と、多値の宛先を
  // 扱う経路を確かめるため。
  const issued = "iss" in claims ? signed : signed.setIssuer(issuer);
  const token = "aud" in claims ? issued : issued.setAudience(clientId);

  return (
    withExpiry && !("exp" in claims)
      ? token.setExpirationTime(Math.floor(nowMs / 1000) + 3600)
      : token
  ).sign(key);
}

/**
 * token endpoint が返す ID Token と、認可要求で受け取った challenge。
 * どちらも認可要求の後に確定するため、参照を差し替えられる形で渡す。
 */
type IssuedToken = { value: string; challenge: string };

function s256(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

function challengeOf(authorizationUrl: string): string {
  return new URL(authorizationUrl).searchParams.get("code_challenge") ?? "";
}

/** IdP の 4 つの口に応答する実装を組み立てる。 */
function createIdp(issued: IssuedToken, expiresIn: number | undefined): typeof fetch {
  return vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);

    if (url.endsWith("/.well-known/openid-configuration")) {
      return json(discovery);
    }
    if (url.endsWith("/oidc/jwks")) {
      return json({ keys: [{ ...publicJwk, kid: "test-key", alg: "RS256", use: "sig" }] });
    }
    if (url.endsWith("/oidc/token")) {
      const verifier = new URLSearchParams(String(init?.body)).get("code_verifier");
      if (verifier === null || s256(verifier) !== issued.challenge) {
        return json({ error: "invalid_grant" }, 400);
      }

      return json({ access_token: "access-token", id_token: issued.value, expires_in: expiresIn });
    }
    if (url.endsWith("/oidc/logout")) {
      return json({ status: "logged_out" });
    }

    return json({ error: "not_found" }, 404);
  });
}

function createResolver(
  fetchImpl: typeof fetch,
  at: number = nowMs,
  resolveRole?: (accessToken: string) => Promise<SessionRole>,
  resolveRegistration?: DefaultSessionResolverDeps["resolveRegistration"],
) {
  return createDefaultSessionResolver({
    issuer,
    clientId,
    redirectUri,
    scopes: "openid profile email",
    sessionSecret,
    maxUrlBytes: 8_000,
    resolveRole,
    resolveRegistration,
    fetchImpl,
    now: () => at,
  });
}

/**
 * 認可要求を出し、その nonce を載せた ID Token を IdP に用意させるところまで進める。
 *
 * @remarks
 * nonce は認可要求の時点で決まり、IdP はそれを ID Token へ載せて返します。実物と同じ順序を
 * 踏まないと、nonce の検証を通れるケースが 1 つも作れません。
 */
async function startSignIn(
  options: {
    claims?: Readonly<Record<string, unknown>>;
    key?: CryptoKey;
    expiresIn?: number;
    returnUrl?: string;
    withIdTokenExpiry?: boolean;
    resolveRole?: (accessToken: string) => Promise<SessionRole>;
    resolveRegistration?: DefaultSessionResolverDeps["resolveRegistration"];
  } = {},
) {
  const issued: IssuedToken = { value: "", challenge: "" };
  const fetchImpl = createIdp(issued, "expiresIn" in options ? options.expiresIn : 3600);
  const resolver = createResolver(
    fetchImpl,
    nowMs,
    options.resolveRole,
    options.resolveRegistration,
  );
  const started = await resolver.startAuthorization(options.returnUrl ?? "/");

  issued.challenge = challengeOf(started.authorizationUrl);
  issued.value = await issueIdToken(
    { sub: "user-1", nonce: started.transaction.nonce, ...options.claims },
    options.key,
    options.withIdTokenExpiry ?? true,
  );

  return {
    ...started,
    resolver,
    fetchImpl,
    complete: async () =>
      resolver.completeAuthorization({
        code: "authorization-code",
        state: started.transaction.state,
        transaction: started.transaction,
      }),
  };
}

describe("createDefaultSessionResolver", () => {
  // ----- 正常系 -----
  it("認可 URL に PKCE と一時状態を載せる", async () => {
    const { authorizationUrl, transaction } = await startSignIn();
    const destination = new URL(authorizationUrl);
    const params = destination.searchParams;

    expect(`${destination.origin}${destination.pathname}`).toBe(discovery.authorization_endpoint);
    expect(params.get("response_type")).toBe("code");
    expect(params.get("client_id")).toBe(clientId);
    expect(params.get("redirect_uri")).toBe(redirectUri);
    expect(params.get("scope")).toBe("openid profile email");
    expect(params.get("code_challenge")).toBe(s256(transaction.codeVerifier));
    expect(params.get("code_challenge_method")).toBe("S256");
    expect(params.get("state")).toBe(transaction.state);
    expect(params.get("nonce")).toBe(transaction.nonce);
  });

  it("認可要求ごとに、用途の違う一時値を新しく作る", async () => {
    const { resolver, transaction: first } = await startSignIn();
    const { transaction: second } = await resolver.startAuthorization("/");

    const values = [first, second].flatMap(({ state, nonce, codeVerifier }) => [
      state,
      nonce,
      codeVerifier,
    ]);

    expect(new Set(values).size).toBe(6);
  });

  it("設定された scope を認可要求に載せる", async () => {
    const resolver = createDefaultSessionResolver({
      issuer,
      clientId,
      redirectUri,
      scopes: "openid offline_access",
      sessionSecret,
      maxUrlBytes: 8_000,
      fetchImpl: createIdp({ value: "", challenge: "" }, 3600),
    });

    const { authorizationUrl } = await resolver.startAuthorization("/");

    expect(new URL(authorizationUrl).searchParams.get("scope")).toBe("openid offline_access");
  });

  it("認可コードの交換を、所定の項目のフォームで送る", async () => {
    const { fetchImpl, transaction, complete } = await startSignIn();

    await complete();

    const sent = vi
      .mocked(fetchImpl)
      .mock.calls.filter(([, options]) => options?.method === "POST");
    expect(sent).toHaveLength(1);
    const [input, init] = sent[0] ?? [];
    expect(String(input)).toBe(discovery.token_endpoint);
    expect(new Headers(init?.headers).get("content-type")).toContain(
      "application/x-www-form-urlencoded",
    );
    expect([...new URLSearchParams(String(init?.body))].sort()).toEqual([
      ["client_id", clientId],
      ["code", "authorization-code"],
      ["code_verifier", transaction.codeVerifier],
      ["grant_type", "authorization_code"],
      ["redirect_uri", redirectUri],
    ]);
  });

  it("認可 URL に検証子そのものを載せない", async () => {
    const { authorizationUrl, transaction } = await startSignIn();

    expect(authorizationUrl).not.toContain(transaction.codeVerifier);
  });

  it("復帰先を一時状態へ持ち回る", async () => {
    const { transaction } = await startSignIn({ returnUrl: "/settings?tab=general" });

    expect(transaction.returnUrl).toBe("/settings?tab=general");
  });

  it("認可コードを session へ交換する", async () => {
    const { complete } = await startSignIn({ claims: { sub: "user-john-doe" } });

    const record = await complete();

    expect(record.session.userId).toBe("user-john-doe");
    expect(record.accessToken).toBe("access-token");
  });

  it("access token の残り時間から失効時刻を決める", async () => {
    const { complete } = await startSignIn({ expiresIn: 300 });

    const record = await complete();

    expect(record.session.expiresAt).toEqual(new Date(nowMs + 300 * 1000));
  });

  it("残り時間を返さない IdP では ID Token の失効時刻へ落とす", async () => {
    const { complete } = await startSignIn({ expiresIn: undefined });

    const record = await complete();

    expect(record.session.expiresAt).toEqual(new Date(nowMs + 3600 * 1000));
  });

  it("役割は取得口が返した値になる", async () => {
    const { complete } = await startSignIn({ resolveRole: async () => SESSION_ROLE.admin });

    const record = await complete();

    expect(record.session.role).toBe(SESSION_ROLE.admin);
  });

  it("ID Token の役割の claim は読まない", async () => {
    const { complete } = await startSignIn({
      claims: { role: SESSION_ROLE.admin },
      resolveRole: async () => SESSION_ROLE.user,
    });

    const record = await complete();

    expect(record.session.role).toBe(SESSION_ROLE.user);
  });

  it("取得口へ Access Token を渡す", async () => {
    const seen: string[] = [];
    const { complete } = await startSignIn({
      resolveRole: async (accessToken) => {
        seen.push(accessToken);

        return SESSION_ROLE.user;
      },
    });

    const record = await complete();

    expect(seen).toEqual([record.accessToken]);
  });

  it("役割の取得口を渡さなければ、権限を持たない側に倒す", async () => {
    const { complete } = await startSignIn();

    expect((await complete()).session.role).toBe(SESSION_ROLE.user);
  });

  it("宛先が多値でも、azp が client と一致すれば受け入れる", async () => {
    const { complete } = await startSignIn({
      claims: { aud: [clientId, "example-resource-api"], azp: clientId },
    });

    const record = await complete();

    expect(record.session.userId).toBe("user-1");
  });

  it.each(["eligible", "registered"] as const)(
    "登録照会が %s ならロール付与を保留する",
    async (status) => {
      const resolveRole = vi.fn(async () => SESSION_ROLE.admin);
      const resolveRegistration = vi.fn(async () => status);
      const { complete, transaction } = await startSignIn({
        resolveRole,
        resolveRegistration,
        returnUrl: "/account/settings",
      });

      const record = await complete();

      expect(resolveRegistration).toHaveBeenCalledWith("access-token");
      expect(resolveRole).not.toHaveBeenCalled();
      expect(record.session).toMatchObject({
        role: null,
        registration: status,
        attempt: transaction.state,
        returnUrl: "/account/settings",
      });
    },
  );

  // sample:begin
  it("復帰先の指定がなく登録可能なら登録後の復帰先をマイページにする", async () => {
    const { resolver, transaction } = await startSignIn({
      resolveRegistration: async () => "eligible",
    });
    const record = await resolver.completeAuthorization({
      code: "authorization-code",
      state: transaction.state,
      transaction: { ...transaction, hasReturnUrl: false },
    });
    expect(record.session).toMatchObject({
      role: null,
      registration: "eligible",
      returnUrl: "/mypage",
    });
  });

  // sample:end

  it("既定の連携ログインの記録と登録継続用の参照を一緒に復元する", async () => {
    const { resolver, complete } = await startSignIn();
    const record = { ...(await complete()), registrationReference: "current-reference" };

    await expect(resolver.restore(await resolver.seal(record))).resolves.toEqual(record);
  });

  it("所有ログインの登録用記録を復元し、IdP ログアウトへは送らない", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const resolver = createResolver(fetchImpl);
    const record: AuthorizationRecord = {
      source: "owned",
      issuer,
      accessToken: "owned-access-token",
      binding: { browser: "browser-reference", generation: "current-generation" },
      session: {
        userId: "user-1",
        expiresAt: new Date(nowMs + 60_000),
        role: null,
        attempt: "registration-attempt",
        returnUrl: "/account/settings",
        registration: "eligible",
      },
    };

    const restored = await resolver.restore(await resolver.seal(record));

    expect(restored).toEqual(record);
    await expect(
      resolver.restore(
        await resolver.seal({ ...record, registrationReference: "legacy-reference" }),
      ),
    ).resolves.toBeNull();
    if (restored === null) throw new Error("登録用記録を復元できませんでした");
    await expect(resolver.endSession(restored)).resolves.toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("連携ログインの発行元と世代を復元し、従来の登録参照との併用を拒む", async () => {
    const resolver = createResolver(vi.fn<typeof fetch>());
    const record: AuthorizationRecord = {
      source: "federation",
      accessToken: "access-token",
      idToken: "id-token",
      binding: { browser: "browser", generation: "generation" },
      session: { userId: "user-1", role: SESSION_ROLE.user, expiresAt: new Date(nowMs + 60_000) },
    };
    await expect(resolver.restore(await resolver.seal(record))).resolves.toEqual(record);
    await expect(
      resolver.restore(
        await resolver.seal({ ...record, registrationReference: "legacy-reference" }),
      ),
    ).resolves.toBeNull();
  });

  it("封緘した cookie を復元する", async () => {
    const { resolver, complete } = await startSignIn();
    const record = await complete();

    const restored = await resolver.restore(await resolver.seal(record));

    expect(restored).toEqual(record);
  });

  it("封緘した cookie にトークンを平文で置かない", async () => {
    const { resolver, complete } = await startSignIn();
    const record = await complete();

    const sealed = await resolver.seal(record);

    expect(sealed).not.toContain(record.accessToken);
    expect(sealed).not.toContain(record.session.userId);
  });

  it("封緘した一時状態を復元する", async () => {
    const { resolver, transaction } = await startSignIn({ returnUrl: "/account" });

    const restored = await resolver.restoreTransaction(await resolver.sealTransaction(transaction));

    expect(restored).toEqual(transaction);
  });

  it("封緘した一時状態に検証子を平文で置かない", async () => {
    const { resolver, transaction } = await startSignIn();

    const sealed = await resolver.sealTransaction(transaction);

    expect(sealed).not.toContain(transaction.codeVerifier);
    expect(sealed).not.toContain(transaction.state);
  });

  it("ログアウトの送り先に id_token_hint を載せる", async () => {
    const { resolver, complete } = await startSignIn();
    const record = await complete();

    const sent = await resolver.endSession(record);

    expect(sent).not.toBeNull();

    const destination = new URL(sent ?? "");

    expect(`${destination.origin}${destination.pathname}`).toBe(`${issuer}/oidc/logout`);
    expect(destination.searchParams.get("id_token_hint")).toBe(record.idToken);
    expect(destination.searchParams.get("client_id")).toBe(clientId);
  });

  it("ログアウトの送り先に Access Token を載せない", async () => {
    const { resolver, complete } = await startSignIn();
    const record = await complete();

    const sent = await resolver.endSession(record);

    expect(sent).not.toBeNull();
    expect(sent).not.toContain(record.accessToken);
  });

  it("ログアウト後の戻り先を callback と同じ origin から導く", async () => {
    const { resolver, complete } = await startSignIn();
    const record = await complete();

    const sent = await resolver.endSession(record);

    expect(sent).not.toBeNull();

    const destination = new URL(sent ?? "");

    expect(destination.searchParams.get("post_logout_redirect_uri")).toBe(
      new URL("/", redirectUri).toString(),
    );
  });

  it("ログアウトの送り先を組み立てるだけで、IdP へは要求を出さない", async () => {
    const { resolver, fetchImpl, complete } = await startSignIn();
    const record = await complete();
    vi.mocked(fetchImpl).mockClear();

    await resolver.endSession(record);

    expect(vi.mocked(fetchImpl)).not.toHaveBeenCalled();
  });

  it("実装を渡さなければ環境の fetch で鍵を取りに行く", async () => {
    const issued: IssuedToken = { value: "", challenge: "" };
    const environmentFetch = createIdp(issued, 3600);
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    vi.stubGlobal("fetch", environmentFetch);

    const resolver = createDefaultSessionResolver({
      issuer,
      clientId,
      redirectUri,
      scopes: "openid",
      sessionSecret,
      maxUrlBytes: 8_000,
      resolveRole: async () => SESSION_ROLE.user,
      now: () => nowMs,
    });
    const started = await resolver.startAuthorization("/");
    issued.challenge = challengeOf(started.authorizationUrl);
    issued.value = await issueIdToken({ sub: "user-1", nonce: started.transaction.nonce });

    await resolver.completeAuthorization({
      code: "authorization-code",
      state: started.transaction.state,
      transaction: started.transaction,
    });

    expect(
      vi
        .mocked(environmentFetch)
        .mock.calls.some(([input]) => String(input).endsWith("/oidc/jwks")),
    ).toBe(true);
  });

  it("時計を渡さなければ実時計で封緘する", async () => {
    const issued: IssuedToken = { value: "", challenge: "" };
    const resolver = createDefaultSessionResolver({
      issuer,
      clientId,
      redirectUri,
      scopes: "openid",
      sessionSecret,
      maxUrlBytes: 8_000,
      resolveRole: async () => SESSION_ROLE.user,
      fetchImpl: createIdp(issued, 3600),
    });
    const started = await resolver.startAuthorization("/");

    const restored = await resolver.restoreTransaction(
      await resolver.sealTransaction(started.transaction),
    );

    expect(restored).toEqual(started.transaction);
  });

  it.each([
    { name: "開発用と明示した", source: "development" as const, idToken: "id-token" },
    { name: "出どころを持たない以前の", source: undefined, idToken: "test-id-token:user-1" },
  ])("$name 開発ログインの記録では、IdP へ要求を出さない", async ({ source, idToken }) => {
    const fetchImpl = vi.fn<typeof fetch>();

    const destination = await createResolver(fetchImpl).endSession({
      ...(source === undefined ? {} : { source }),
      session: { userId: "user-1", role: SESSION_ROLE.user, expiresAt: new Date(nowMs + 60_000) },
      accessToken: "access-token",
      idToken,
    });

    expect(destination).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("ログアウトの口を持たない IdP なら送り先を返さない", async () => {
    const issued: IssuedToken = { value: "", challenge: "" };
    const fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
      if (String(input).endsWith("/.well-known/openid-configuration")) {
        return json({ ...discovery, end_session_endpoint: undefined });
      }

      return createIdp(issued, 3600)(input, init);
    });
    const resolver = createResolver(fetchImpl);
    const started = await resolver.startAuthorization("/");
    issued.challenge = challengeOf(started.authorizationUrl);
    issued.value = await issueIdToken({ sub: "user-1", nonce: started.transaction.nonce });
    const record = await resolver.completeAuthorization({
      code: "authorization-code",
      state: started.transaction.state,
      transaction: started.transaction,
    });

    expect(await resolver.endSession(record)).toBeNull();
  });

  // ----- 異常系 -----
  it.each([ErrorKind.UNAUTHENTICATED, ErrorKind.UNAVAILABLE])(
    "役割の取得が %s で失敗した場合は認可を完了しない",
    async (kind) => {
      const resolveRole = vi.fn().mockRejectedValue(createAppError(kind));
      const { complete } = await startSignIn({ resolveRole });

      await expect(kindOf(complete)).resolves.toBe(kind);
      expect(resolveRole).toHaveBeenCalledExactlyOnceWith("access-token");
    },
  );

  it("state が一致しなければ交換しない", async () => {
    const { resolver, fetchImpl, transaction } = await startSignIn();

    const kind = await kindOf(() =>
      resolver.completeAuthorization({ code: "code", state: "forged-state", transaction }),
    );

    expect(kind).toBe(ErrorKind.UNAUTHENTICATED);
    expect(
      vi.mocked(fetchImpl).mock.calls.some(([input]) => String(input).endsWith("/oidc/token")),
    ).toBe(false);
  });

  it("宛先が多値のとき、azp が client と一致しなければ受け入れない", async () => {
    const { complete } = await startSignIn({
      claims: { aud: [clientId, "another-client"], azp: "another-client" },
    });

    expect(await kindOf(complete)).toBe(ErrorKind.UNAUTHENTICATED);
  });

  it("登録照会で利用不可の主体にはロールも登録継続も付与しない", async () => {
    const resolveRole = vi.fn(async () => SESSION_ROLE.admin);
    const { complete } = await startSignIn({
      resolveRole,
      resolveRegistration: async () => "unavailable",
    });

    await expect(kindOf(complete)).resolves.toBe(ErrorKind.PERMISSION_DENIED);
    expect(resolveRole).not.toHaveBeenCalled();
  });

  it("nonce が一致しなければ落とす", async () => {
    const { complete } = await startSignIn({ claims: { nonce: "forged-nonce" } });

    expect(await kindOf(complete)).toBe(ErrorKind.UNAUTHENTICATED);
  });

  it.each([
    { claim: "iss", value: "https://other-idp.example.test" },
    { claim: "aud", value: "another-client" },
    { claim: "exp", value: Math.floor(nowMs / 1000) - 60 },
  ])("署名が正しくても $claim が合わない ID Token を落とす", async ({ claim, value }) => {
    const resolveRole = vi.fn(async () => SESSION_ROLE.admin);
    const { complete } = await startSignIn({ claims: { [claim]: value }, resolveRole });

    await expect(complete()).rejects.toMatchObject({
      kind: ErrorKind.UNAUTHENTICATED,
      cause: { claim },
    });
    expect(resolveRole).not.toHaveBeenCalled();
  });

  it("JWKS に無い鍵で署名された ID Token を落とす", async () => {
    const { complete } = await startSignIn({ key: otherKey });

    expect(await kindOf(complete)).toBe(ErrorKind.UNAUTHENTICATED);
  });

  it("subject を持たない ID Token を落とす", async () => {
    const { complete } = await startSignIn({ claims: { sub: undefined } });

    expect(await kindOf(complete)).toBe(ErrorKind.UNAUTHENTICATED);
  });

  it("失効時刻を決められなければ落とす", async () => {
    const { complete } = await startSignIn({ expiresIn: undefined, withIdTokenExpiry: false });

    expect(await kindOf(complete)).toBe(ErrorKind.UNAUTHENTICATED);
  });

  it("Discovery を引けなければログアウトの送り先も組み立てない", async () => {
    const resolver = createResolver(vi.fn<typeof fetch>(async () => json({}, 503)));

    await expect(
      resolver.endSession({
        session: { userId: "user-1", role: SESSION_ROLE.user, expiresAt: new Date(nowMs) },
        accessToken: "access-token",
        idToken: "id-token",
      }),
    ).rejects.toThrow();
  });

  it("Discovery に失敗しても次の呼び出しで取り直す", async () => {
    const issued: IssuedToken = { value: "", challenge: "" };
    let idpIsDown = true;
    const flaky = vi.fn<typeof fetch>(async (input, init) => {
      if (idpIsDown && String(input).endsWith("/.well-known/openid-configuration")) {
        return json({ error: "unavailable" }, 503);
      }

      return createIdp(issued, 3600)(input, init);
    });
    const resolver = createResolver(flaky);

    await expect(resolver.startAuthorization("/")).rejects.toThrow();

    idpIsDown = false;

    await expect(resolver.startAuthorization("/")).resolves.toMatchObject({
      authorizationUrl: expect.stringContaining(issuer),
    });
  });

  it("別の秘密値で封緘された cookie を復元しない", async () => {
    const { resolver, fetchImpl, complete } = await startSignIn();
    const sealed = await resolver.seal(await complete());

    const other = createDefaultSessionResolver({
      issuer,
      clientId,
      redirectUri,
      scopes: "openid",
      sessionSecret: "another-secret-value-that-differs-from-the-original",
      maxUrlBytes: 8_000,
      fetchImpl,
      resolveRole: async () => SESSION_ROLE.user,
      now: () => nowMs,
    });

    expect(await other.restore(sealed)).toBeNull();
  });

  it.each([
    { name: "発行元の無い所有ログイン", base: ownedPayload, change: { issuer: undefined } },
    { name: "ID Token を持つ所有ログイン", base: ownedPayload, change: { idToken: "id-token" } },
    { name: "世代の無い所有ログイン", base: ownedPayload, change: { binding: undefined } },
    { name: "ID Token の無い連携ログイン", base: federatedPayload, change: { idToken: undefined } },
    { name: "発行元を持つ連携ログイン", base: federatedPayload, change: { issuer } },
  ])("$name の封緘を復元しない", async ({ base, change }) => {
    const resolver = createResolver(vi.fn<typeof fetch>());

    await expect(resolver.restore(await sealPayload(base))).resolves.not.toBeNull();
    await expect(resolver.restore(await sealPayload({ ...base, ...change }))).resolves.toBeNull();
  });

  it("失効した cookie を復元しない", async () => {
    const { resolver, fetchImpl, complete } = await startSignIn({ expiresIn: 300 });
    const sealed = await resolver.seal(await complete());

    const later = createResolver(fetchImpl, nowMs + 301 * 1000);

    expect(await later.restore(sealed)).toBeNull();
  });

  it("壊れた cookie を復元しない", async () => {
    const { resolver } = await startSignIn();

    expect(await resolver.restore("not-a-sealed-value")).toBeNull();
  });

  it("壊れた一時状態を復元しない", async () => {
    const { resolver } = await startSignIn();

    expect(await resolver.restoreTransaction("not-a-sealed-value")).toBeNull();
  });

  it("期限を過ぎた一時状態を復元しない", async () => {
    const { resolver, fetchImpl, transaction } = await startSignIn();
    const sealed = await resolver.sealTransaction(transaction);

    const later = createResolver(fetchImpl, nowMs + 601 * 1000);

    expect(await later.restoreTransaction(sealed)).toBeNull();
  });
});
