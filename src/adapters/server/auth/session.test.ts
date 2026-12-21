import { beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_ROLE } from "@/model/session";
import {
  activateRegistrationSession,
  getAccessToken,
  getRegistrationAccessToken,
  signOut,
  storeSession,
  storeTransaction,
  takeTransaction,
  verifyRegistrationSession,
  verifySession,
} from "./session";

const localSignIn = vi.hoisted(() => vi.fn());

const cookieStore = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
  delete: vi.fn(),
}));
const { taintObjectReference } = vi.hoisted(() => ({ taintObjectReference: vi.fn() }));
const resolver = vi.hoisted(() => ({
  restore: vi.fn(),
  seal: vi.fn(),
  sealTransaction: vi.fn(),
  restoreTransaction: vi.fn(),
  endSession: vi.fn(),
}));

vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
vi.mock("../taint/taint", () => ({ taintObjectReference }));
vi.mock("./resolver", () => ({ getSessionResolver: () => resolver }));
vi.mock("@/config/auth/auth.server", () => ({
  getAuthConfig: () => ({
    redirectUri: "http://localhost:3000/api/auth/callback",
    localSignIn: localSignIn(),
  }),
}));

const session = {
  userId: "user-1",
  role: SESSION_ROLE.user,
  expiresAt: new Date(Date.now() + 3600 * 1000),
};
const record = { session, accessToken: "access-token", idToken: "id-token" };

const transaction = {
  state: "state-value",
  codeVerifier: "verifier-value",
  nonce: "nonce-value",
  returnUrl: "/settings",
};

beforeEach(() => {
  vi.clearAllMocks();
  cookieStore.get.mockReturnValue(undefined);
  resolver.restore.mockResolvedValue(null);
  resolver.sealTransaction.mockResolvedValue("sealed-transaction");
  resolver.restoreTransaction.mockResolvedValue(transaction);
});

describe("verifySession", () => {
  // ----- 正常系 -----
  it("cookie から復元した身元を返す", async () => {
    cookieStore.get.mockReturnValue({ value: "sealed" });
    resolver.restore.mockResolvedValue(record);

    expect(await verifySession()).toEqual(session);
  });

  it("復元した記録を、client へ渡せないものとして登録する", async () => {
    cookieStore.get.mockReturnValue({ value: "sealed" });
    resolver.restore.mockResolvedValue(record);

    await verifySession();

    expect(taintObjectReference).toHaveBeenCalledWith(expect.any(String), record);
  });

  // ----- 異常系 -----
  it("cookie が無ければ null にする", async () => {
    expect(await verifySession()).toBeNull();
  });

  it("復元できなければ null にする", async () => {
    cookieStore.get.mockReturnValue({ value: "broken" });

    expect(await verifySession()).toBeNull();
  });

  it("復元できなければ、client へ渡せないものとして登録しない", async () => {
    cookieStore.get.mockReturnValue({ value: "broken" });

    await verifySession();

    expect(taintObjectReference).not.toHaveBeenCalled();
  });
});

describe("getAccessToken", () => {
  // ----- 正常系 -----
  it("復元した Bearer を返す", async () => {
    cookieStore.get.mockReturnValue({ value: "sealed" });
    resolver.restore.mockResolvedValue(record);

    expect(await getAccessToken()).toBe("access-token");
  });

  // ----- 異常系 -----
  it("未認証なら null にする", async () => {
    expect(await getAccessToken()).toBeNull();
  });
});

describe("storeSession", () => {
  // ----- 正常系 -----
  it("封緘した値を session の cookie へ載せる", async () => {
    resolver.seal.mockResolvedValue("sealed-value");

    await storeSession(record);

    expect(cookieStore.set).toHaveBeenCalledWith(
      "auth_session",
      "sealed-value",
      expect.objectContaining({ httpOnly: true, sameSite: "lax", path: "/" }),
    );
  });

  it("cookie の寿命を session の失効時刻に合わせる", async () => {
    resolver.seal.mockResolvedValue("sealed-value");

    await storeSession(record);

    const options = cookieStore.set.mock.calls[0]?.[2];

    expect(options?.maxAge).toBeGreaterThan(3500);
    expect(options?.maxAge).toBeLessThanOrEqual(3600);
  });

  // ----- 異常系 -----
  it("失効済みの session なら寿命を 0 にする", async () => {
    resolver.seal.mockResolvedValue("sealed-value");

    await storeSession({ ...record, session: { ...session, expiresAt: new Date(0) } });

    expect(cookieStore.set.mock.calls[0]?.[2]).toMatchObject({ maxAge: 0 });
  });
});

describe("signOut", () => {
  // ----- 正常系 -----
  it("session の cookie を破棄する", async () => {
    await signOut();

    expect(cookieStore.delete).toHaveBeenCalledWith("auth_session");
  });

  it("復元できた session の分だけ、IdP のログアウトへの送り先を返す", async () => {
    cookieStore.get.mockReturnValue({ value: "sealed" });
    resolver.restore.mockResolvedValue(record);
    resolver.endSession.mockResolvedValue("https://idp.example.test/oidc/logout?id_token_hint=x");

    expect(await signOut()).toBe("https://idp.example.test/oidc/logout?id_token_hint=x");
    expect(resolver.endSession).toHaveBeenCalledWith(record);
  });

  it("終わらせる口を持たない IdP なら送り先を返さない", async () => {
    cookieStore.get.mockReturnValue({ value: "sealed" });
    resolver.restore.mockResolvedValue(record);
    resolver.endSession.mockResolvedValue(null);

    expect(await signOut()).toBeNull();
  });

  // ----- 異常系 -----
  it("未認証なら IdP へ送らず、送り先も返さない", async () => {
    expect(await signOut()).toBeNull();
    expect(resolver.endSession).not.toHaveBeenCalled();
  });

  it("送り先を組み立てられなくても cookie は破棄済みにする", async () => {
    cookieStore.get.mockReturnValue({ value: "sealed" });
    resolver.restore.mockResolvedValue(record);
    resolver.endSession.mockRejectedValue(new Error("IdP が応答しません"));

    await expect(signOut()).rejects.toThrow("IdP が応答しません");
    expect(cookieStore.delete).toHaveBeenCalledWith("auth_session");
  });
});

describe("storeTransaction", () => {
  // ----- 正常系 -----
  it("封緘した一時状態を短い寿命の cookie へ載せる", async () => {
    await storeTransaction(transaction);

    expect(cookieStore.set).toHaveBeenCalledWith(
      "auth_tx",
      "sealed-transaction",
      expect.objectContaining({ httpOnly: true, maxAge: 600 }),
    );
  });

  it("cookie に一時状態を平文で置かない", async () => {
    await storeTransaction(transaction);

    expect(String(cookieStore.set.mock.calls[0]?.[1])).not.toContain(transaction.codeVerifier);
  });
});

describe("takeTransaction", () => {
  // ----- 正常系 -----
  it("保存した一時状態を返す", async () => {
    cookieStore.get.mockReturnValue({ value: "sealed-transaction" });

    expect(await takeTransaction()).toEqual(transaction);
  });

  it("取り出しと同時に破棄する", async () => {
    cookieStore.get.mockReturnValue({ value: "sealed-transaction" });

    await takeTransaction();

    expect(cookieStore.delete).toHaveBeenCalledWith("auth_tx");
  });

  // ----- 異常系 -----
  it("cookie が無ければ null にする", async () => {
    expect(await takeTransaction()).toBeNull();
  });

  it("復元できない値でも cookie を破棄する", async () => {
    cookieStore.get.mockReturnValue({ value: "broken" });
    resolver.restoreTransaction.mockResolvedValue(null);

    expect(await takeTransaction()).toBeNull();
    expect(cookieStore.delete).toHaveBeenCalledWith("auth_tx");
  });
});

describe("verifyRegistrationSession", () => {
  const pending = {
    ...session,
    role: null,
    attempt: "attempt-1",
    returnUrl: "/mypage",
    registration: "eligible",
  };

  beforeEach(() => {
    cookieStore.get.mockReturnValue({ value: "sealed" });
    resolver.restore.mockResolvedValue({ ...record, session: pending });
    resolver.seal.mockResolvedValue("active-cookie");
  });

  it("登録専用の身元と資格情報を通常の認可へ渡さない", async () => {
    await expect(verifySession()).resolves.toBeNull();
    await expect(getAccessToken()).resolves.toBeNull();
    await expect(verifyRegistrationSession()).resolves.toEqual(pending);
    await expect(getRegistrationAccessToken()).resolves.toBe(record.accessToken);
  });

  it("フォームを開いた試みと一致するときだけ通常セッションへ切り替える", async () => {
    await expect(
      activateRegistrationSession("stale-attempt", SESSION_ROLE.admin),
    ).resolves.toBeNull();
    expect(cookieStore.set).not.toHaveBeenCalled();

    await expect(activateRegistrationSession("attempt-1", SESSION_ROLE.admin)).resolves.toBe(
      "/mypage",
    );
    expect(resolver.seal).toHaveBeenCalledWith({
      ...record,
      session: { ...session, role: SESSION_ROLE.admin },
    });
    expect(cookieStore.set).toHaveBeenCalledOnce();
  });
});

describe("local owned session binding", () => {
  it("別ブラウザの Cookie から Bearer を取り出せない", async () => {
    localSignIn.mockReturnValueOnce({});
    cookieStore.get.mockReturnValue({ value: "other-browser" });
    resolver.restore.mockResolvedValue({
      ...record,
      binding: { browser: "browser-1", generation: "previous-generation" },
    });

    expect(await getAccessToken()).toBeNull();
  });
});
