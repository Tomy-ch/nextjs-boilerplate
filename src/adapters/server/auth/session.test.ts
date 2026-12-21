import { beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_ROLE } from "@/model/session";
import {
  activateRegistrationSession,
  clearSession,
  getAccessToken,
  getAuthRedirectOrigin,
  getRegistrationAccessToken,
  signOut,
  storeSession,
  storeTransaction,
  takeTransaction,
  verifyRegistrationSession,
  verifySession,
} from "./session";

// sample:begin
import {
  advanceSessionBinding,
  beginBrowserAttempt,
  createBrowserAttempt,
  resetBrowserAttempt,
} from "./sign-in-attempt";

// sample:end

const localSignIn = vi.hoisted(() => vi.fn()); // sample:line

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
    localSignIn: localSignIn(), // sample:line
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
  localSignIn.mockReset(); // sample:line
  cookieStore.get.mockReset().mockReturnValue(undefined);
  cookieStore.delete.mockReset();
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

describe("getAuthRedirectOrigin", () => {
  // ----- 正常系 -----
  it("設定した callback URL から公開オリジンだけを返す", () => {
    expect(getAuthRedirectOrigin()).toBe("http://localhost:3000");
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

  // sample:begin
  it("有効な世代でも別ブラウザに紐付く Cookie からは Bearer を取り出さない", async () => {
    localSignIn.mockReturnValue({});
    const browser = createBrowserAttempt();
    if (browser === null) throw new Error("ブラウザ参照を発行できませんでした");
    const binding = beginBrowserAttempt(browser, "running");
    if (binding === null) throw new Error("試行を開始できませんでした");
    expect(advanceSessionBinding(binding, "running", "active")).toBe(true);
    resolver.restore.mockResolvedValue({ ...record, binding });
    cookieStore.get.mockReturnValue({ value: browser });

    expect(await getAccessToken()).toBe(record.accessToken);

    cookieStore.get.mockReturnValue({ value: "different-browser" });
    expect(await getAccessToken()).toBeNull();

    cookieStore.get.mockReturnValue({ value: browser });
    expect(resetBrowserAttempt(browser, binding.generation)).toBe(true);
    const replacement = beginBrowserAttempt(browser, "running");
    if (replacement === null) throw new Error("新しい試行を開始できませんでした");
    expect(advanceSessionBinding(replacement, "running", "active")).toBe(true);
    expect(await getAccessToken()).toBeNull();

    resolver.restore.mockResolvedValue({ ...record, binding: replacement });
    expect(await getAccessToken()).toBe(record.accessToken);
  });
  // sample:end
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
    cookieStore.get.mockImplementation((name: string) =>
      name === "auth_registration" ? { value: "browser-reference" } : { value: "sealed" },
    );
    resolver.restore.mockResolvedValue({
      ...record,
      session: pending,
      registrationReference: "browser-reference",
    });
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
      registrationReference: "browser-reference",
    });
    expect(cookieStore.set).toHaveBeenCalledExactlyOnceWith(
      "auth_session",
      "active-cookie",
      expect.objectContaining({ httpOnly: true, maxAge: expect.any(Number) }),
    );
  });

  it("参照が存在しない旧形式の登録用セッションは継続に使えない", async () => {
    resolver.restore.mockResolvedValue({ ...record, session: pending });

    await expect(verifyRegistrationSession()).resolves.toBeNull();
    await expect(activateRegistrationSession("attempt-1", SESSION_ROLE.user)).resolves.toBeNull();
    expect(cookieStore.set).not.toHaveBeenCalled();
  });

  it("別の登録用セッションで参照を更新し、通常セッションを発行する場合は参照を削除する", async () => {
    await storeSession({ ...record, session: { ...pending, registration: "eligible" } });
    await storeSession({
      ...record,
      session: { ...pending, registration: "eligible", userId: "user-2" },
    });

    expect(cookieStore.set.mock.calls[0]?.[0]).toBe("auth_registration");
    expect(cookieStore.set.mock.calls[2]?.[0]).toBe("auth_registration");
    expect(cookieStore.set.mock.calls[2]?.[1]).not.toBe(cookieStore.set.mock.calls[0]?.[1]);

    cookieStore.set.mockClear();
    await storeSession(record);
    expect(cookieStore.delete).toHaveBeenCalledWith("auth_registration");
    expect(cookieStore.set).toHaveBeenCalledExactlyOnceWith(
      "auth_session",
      "active-cookie",
      expect.objectContaining({ httpOnly: true }),
    );
  });

  it("登録用セッションを発行するとき、封緘した記録とブラウザに同じ参照を置く", async () => {
    await storeSession({ ...record, session: { ...pending, registration: "eligible" } });

    const [cookie, reference, options] = cookieStore.set.mock.calls[0] ?? [];
    expect(cookie).toBe("auth_registration");
    expect(reference).toEqual(expect.any(String));
    expect(options).toMatchObject({
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      maxAge: expect.any(Number),
    });
    expect(resolver.seal).toHaveBeenCalledWith(
      expect.objectContaining({ registrationReference: reference }),
    );
    expect(cookieStore.set.mock.calls[1]).toEqual(["auth_session", "active-cookie", options]);
  });

  it("昇格済みの記録は現在の参照でだけ利用でき、ログアウト後は同じ記録を受理しない", async () => {
    let reference: string | undefined = "browser-reference";
    cookieStore.get.mockImplementation((name: string) =>
      name === "auth_registration"
        ? reference === undefined
          ? undefined
          : { value: reference }
        : { value: "sealed" },
    );
    cookieStore.delete.mockImplementation((name: string) => {
      if (name === "auth_registration") reference = undefined;
    });
    resolver.restore.mockResolvedValue({ ...record, registrationReference: reference });
    resolver.endSession.mockResolvedValue(null);

    await expect(getAccessToken()).resolves.toBe(record.accessToken);
    await signOut();
    expect(cookieStore.delete).toHaveBeenCalledWith("auth_registration");
    await expect(getAccessToken()).resolves.toBeNull();
    reference = "new-browser-reference";
    await expect(verifySession()).resolves.toBeNull();
  });

  it("登録継続の封緘直後に参照が失効した場合は通常セッションを書かない", async () => {
    resolver.seal.mockImplementationOnce(async () => {
      cookieStore.get.mockReturnValue(undefined);
      return "active-cookie";
    });

    await expect(activateRegistrationSession("attempt-1", SESSION_ROLE.user)).resolves.toBeNull();
    expect(cookieStore.set).not.toHaveBeenCalled();
  });
});

describe("clearSession", () => {
  it("通常の認証 Cookie と登録継続用の参照を破棄する", async () => {
    await clearSession();

    expect(cookieStore.delete.mock.calls).toEqual([["auth_session"], ["auth_registration"]]);
  });
});
