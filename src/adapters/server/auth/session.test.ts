import { beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_ROLE } from "@/model/session";
import {
  activateRegistrationSession,
  beginDevelopmentSession,
  browserAttemptContext,
  clearSession,
  discardBrowserSession,
  getAccessToken,
  getAuthRedirectOrigin,
  getRegistrationAccessToken,
  matchesLocalAuthOrigin,
  ownedSignInEnabled,
  prepareBrowserAttempt,
  readBrowserCookie,
  signOut,
  storeBoundSession,
  storeSession,
  storeTransaction,
  takeTransaction,
  verifyRegistrationSession,
  verifySession,
} from "./session";
import * as attempts from "./sign-in-attempt";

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

const pending = {
  ...session,
  role: null,
  attempt: "attempt-1",
  returnUrl: "/mypage",
  registration: "eligible",
};

function prepareRegistration() {
  cookieStore.get.mockImplementation((name: string) =>
    name === "auth_registration" ? { value: "browser-reference" } : { value: "sealed" },
  );
  resolver.restore.mockResolvedValue({
    ...record,
    session: pending,
    registrationReference: "browser-reference",
  });
  resolver.seal.mockResolvedValue("active-cookie");
}

function beginLocal(stage: "running" | "federation" = "running") {
  localSignIn.mockReturnValue({}); // sample:line
  const browser = attempts.createBrowserAttempt();
  if (browser === null) throw new Error("参照を作成できませんでした");
  const binding = attempts.beginBrowserAttempt(browser, stage);
  if (binding === null) throw new Error("試行を開始できませんでした");
  cookieStore.get.mockImplementation((name: string) => ({
    value: name === "auth_browser" ? browser : "sealed",
  }));
  return binding;
}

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
  it("従来の設定では世代管理付きの記録と所有ログインの記録を受理しない", async () => {
    cookieStore.get.mockReturnValue({ value: "sealed" });
    resolver.restore.mockResolvedValueOnce({
      ...record,
      binding: { browser: "browser", generation: "generation" },
    });
    expect(await verifySession()).toBeNull();
    resolver.restore.mockResolvedValueOnce({ ...record, source: "owned" });
    expect(await verifySession()).toBeNull();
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
    const browser = attempts.createBrowserAttempt();
    if (browser === null) throw new Error("ブラウザ参照を発行できませんでした");
    const binding = attempts.beginBrowserAttempt(browser, "running");
    if (binding === null) throw new Error("試行を開始できませんでした");
    expect(attempts.advanceSessionBinding(binding, "running", "active")).toBe(true);
    resolver.restore.mockResolvedValue({ ...record, binding });
    cookieStore.get.mockReturnValue({ value: browser });

    expect(await getAccessToken()).toBe(record.accessToken);

    cookieStore.get.mockReturnValue({ value: "different-browser" });
    expect(await getAccessToken()).toBeNull();

    cookieStore.get.mockReturnValue({ value: browser });
    expect(attempts.resetBrowserAttempt(browser, binding.generation)).toBe(true);
    const replacement = attempts.beginBrowserAttempt(browser, "running");
    if (replacement === null) throw new Error("新しい試行を開始できませんでした");
    expect(attempts.advanceSessionBinding(replacement, "running", "active")).toBe(true);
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

  describe("登録継続の参照がある場合", () => {
    beforeEach(prepareRegistration);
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
  });
  // ----- 異常系 -----
  it("失効済みの session なら寿命を 0 にする", async () => {
    resolver.seal.mockResolvedValue("sealed-value");

    await storeSession({ ...record, session: { ...session, expiresAt: new Date(0) } });

    expect(cookieStore.set.mock.calls[0]?.[2]).toMatchObject({ maxAge: 0 });
  });
  it("登録継続の参照が残る記録を直接保存しない", async () => {
    await expect(storeSession({ ...record, registrationReference: "reference" })).rejects.toThrow(
      "ブラウザの認証試行を確定できませんでした",
    );
    expect(resolver.seal).not.toHaveBeenCalled();
    expect(cookieStore.set).not.toHaveBeenCalled();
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

  // sample:begin
  it("ログアウト対象が旧世代なら現在の Cookie を破棄しない", async () => {
    beginLocal();
    await expect(signOut("previous")).resolves.toBeNull();
    expect(cookieStore.delete).not.toHaveBeenCalled();
    expect(resolver.endSession).not.toHaveBeenCalled();
  });
  // sample:end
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
  it("従来の設定で世代付きの一時状態を受理しない", async () => {
    cookieStore.get.mockReturnValue({ value: "sealed" });
    resolver.restoreTransaction.mockResolvedValue({
      ...transaction,
      binding: { browser: "browser", generation: "generation" },
    });
    expect(await takeTransaction()).toBeNull();
  });
  // sample:begin
  it("応答が一致したときだけ一時状態を一度消費し、認証処理へ進める", async () => {
    const binding = beginLocal("federation");
    const saved = { ...transaction, binding };
    resolver.restoreTransaction.mockResolvedValue(saved);
    expect(await takeTransaction("different")).toBeNull();
    expect(cookieStore.delete).not.toHaveBeenCalled();
    expect(await takeTransaction(transaction.state)).toEqual(saved);
    expect(cookieStore.delete).toHaveBeenCalledExactlyOnceWith("auth_tx");
    expect(attempts.currentSessionBinding(binding, "running")).toBe(true);
    expect(await takeTransaction(transaction.state)).toBeNull();
    expect(cookieStore.delete).toHaveBeenCalledTimes(1);
  });
  it("一時状態を復元できない場合や同じブラウザに結び付かない場合は破棄しない", async () => {
    const binding = beginLocal("federation");
    resolver.restoreTransaction
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(transaction)
      .mockResolvedValueOnce({ ...transaction, binding: { ...binding, browser: "other" } });
    expect(await takeTransaction(transaction.state)).toBeNull();
    expect(await takeTransaction(transaction.state)).toBeNull();
    expect(await takeTransaction(transaction.state)).toBeNull();
    expect(cookieStore.delete).not.toHaveBeenCalled();
  });
  // sample:end
});

describe("verifyRegistrationSession", () => {
  beforeEach(prepareRegistration);
  it("登録専用の身元と資格情報を通常の認可へ渡さない", async () => {
    await expect(verifySession()).resolves.toBeNull();
    await expect(getAccessToken()).resolves.toBeNull();
    await expect(verifyRegistrationSession()).resolves.toEqual(pending);
  });

  it("参照が存在しない旧形式の登録用セッションは継続に使えない", async () => {
    resolver.restore.mockResolvedValue({ ...record, session: pending });

    await expect(verifyRegistrationSession()).resolves.toBeNull();
    await expect(activateRegistrationSession("attempt-1", SESSION_ROLE.user)).resolves.toBeNull();
    expect(cookieStore.set).not.toHaveBeenCalled();
  });
});
describe("getRegistrationAccessToken", () => {
  it("登録専用の身元にだけ登録用資格情報を返す", async () => {
    prepareRegistration();
    await expect(getRegistrationAccessToken()).resolves.toBe(record.accessToken);
    resolver.restore.mockResolvedValue(record);
    await expect(getRegistrationAccessToken()).resolves.toBeNull();
  });
});
describe("activateRegistrationSession", () => {
  beforeEach(prepareRegistration);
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

  it("登録継続の封緘直後に参照が失効した場合は通常セッションを書かない", async () => {
    resolver.seal.mockImplementationOnce(async () => {
      cookieStore.get.mockReturnValue(undefined);
      return "active-cookie";
    });

    await expect(activateRegistrationSession("attempt-1", SESSION_ROLE.user)).resolves.toBeNull();
    expect(cookieStore.set).not.toHaveBeenCalled();
  });
  // sample:begin
  it.each([true, false])(
    "封緘後も同じ世代の場合だけ昇格して復帰先を返す（世代維持 %s）",
    async (current) => {
      const binding = beginLocal();
      attempts.advanceSessionBinding(binding, "running", "pending");
      resolver.restore.mockResolvedValue({ ...record, session: pending, binding });
      if (!current)
        resolver.seal.mockImplementationOnce(async () => {
          attempts.resetBrowserAttempt(binding.browser);
          return "sealed";
        });
      expect(await activateRegistrationSession(pending.attempt, SESSION_ROLE.user)).toBe(
        current ? pending.returnUrl : null,
      );
      expect(cookieStore.set).toHaveBeenCalledTimes(current ? 1 : 0);
      expect(attempts.currentSessionBinding(binding, "active")).toBe(current);
    },
  );
  // sample:end
});

describe("clearSession", () => {
  it("通常の認証 Cookie と登録継続用の参照を破棄する", async () => {
    await clearSession();

    expect(cookieStore.delete.mock.calls).toEqual([["auth_session"], ["auth_registration"]]);
  });
});

describe("ownedSignInEnabled", () => {
  it("接続設定が無い場合は無効にする", () => {
    expect(ownedSignInEnabled()).toBe(false);
  });
  // sample:begin
  it("接続設定があれば有効にする", () => {
    localSignIn.mockReturnValue({});
    expect(ownedSignInEnabled()).toBe(true);
  });
  // sample:end
});

describe("matchesLocalAuthOrigin", () => {
  const origin = "http://localhost:3000";
  const url = `${origin}/login`;
  it("公開オリジンへの要求では書き込み時だけ送信元も照合する", () => {
    expect(matchesLocalAuthOrigin(new Request(url))).toBe(true);
    expect(matchesLocalAuthOrigin(new Request(url), true)).toBe(false);
    expect(matchesLocalAuthOrigin(new Request(url, { headers: { origin } }), true)).toBe(true);
    expect(
      matchesLocalAuthOrigin(new Request(url, { headers: { origin: "https://other.test" } }), true),
    ).toBe(false);
  });
  it("宛先のオリジンが異なる要求を受理しない", () => {
    expect(matchesLocalAuthOrigin(new Request("https://other.test/login"))).toBe(false);
  });
});

describe("readBrowserCookie", () => {
  it("ブラウザ参照の Cookie がある場合だけ値を返す", async () => {
    expect(await readBrowserCookie()).toBeUndefined();
    cookieStore.get.mockImplementation((name: string) =>
      name === "auth_browser" ? { value: "browser" } : undefined,
    );
    expect(await readBrowserCookie()).toBe("browser");
  });
});

describe("browserAttemptContext", () => {
  it("従来の設定ではブラウザ参照を読まない", async () => {
    expect(await browserAttemptContext()).toBeNull();
    expect(cookieStore.get).not.toHaveBeenCalled();
  });
  // sample:begin
  it("ブラウザに対応する試行と世代を返す", async () => {
    const binding = beginLocal();
    expect(await browserAttemptContext()).toMatchObject({
      generation: binding.generation,
      stage: "running",
    });
  });
  // sample:end
});

describe("prepareBrowserAttempt", () => {
  it("初回は参照を発行して以前のセッションを削除し、次回から参照を再利用する", async () => {
    const id = await prepareBrowserAttempt();
    expect(id).toEqual(expect.any(String));
    expect(cookieStore.set).toHaveBeenCalledExactlyOnceWith(
      "auth_browser",
      id,
      expect.objectContaining({ httpOnly: true, path: "/" }),
    );
    expect(cookieStore.delete).toHaveBeenCalledExactlyOnceWith("auth_session");
    cookieStore.get.mockReturnValue({ value: id });
    expect(await prepareBrowserAttempt()).toBe(id);
    expect(cookieStore.set).toHaveBeenCalledTimes(1);
    expect(cookieStore.delete).toHaveBeenCalledTimes(1);
  });
  it("無効な参照を再発行できなければ Cookie は変更しない", async () => {
    cookieStore.get.mockReturnValue({ value: "expired" });
    using create = vi.spyOn(attempts, "createBrowserAttempt").mockReturnValueOnce(null);
    expect(await prepareBrowserAttempt()).toBeNull();
    expect(create).toHaveBeenCalledOnce();
    expect(cookieStore.set).not.toHaveBeenCalled();
    expect(cookieStore.delete).not.toHaveBeenCalled();
  });
});

describe("beginDevelopmentSession", () => {
  it("従来の設定では試行を開始しない", async () => {
    expect(await beginDevelopmentSession()).toBeUndefined();
    expect(cookieStore.get).not.toHaveBeenCalled();
  });
  // sample:begin
  it("既存のブラウザ参照の世代を更新して開始する", async () => {
    const binding = beginLocal();
    const started = await beginDevelopmentSession();
    expect(started?.browser).toBe(binding.browser);
    expect(started?.generation).not.toBe(binding.generation);
    expect(await browserAttemptContext()).toMatchObject({
      stage: "running",
      generation: started?.generation,
    });
  });
  it("参照を発行できないときは開始を中断する", async () => {
    localSignIn.mockReturnValue({});
    using create = vi.spyOn(attempts, "createBrowserAttempt").mockReturnValueOnce(null);
    await expect(beginDevelopmentSession()).rejects.toThrow(
      "開発用の認証試行を開始できませんでした",
    );
    expect(create).toHaveBeenCalledOnce();
  });
  it("世代が変わって更新できない場合は開始しない", async () => {
    const binding = beginLocal();
    using reset = vi.spyOn(attempts, "resetBrowserAttempt").mockReturnValueOnce(false);
    await expect(beginDevelopmentSession()).rejects.toThrow(
      "開発用の認証試行を更新できませんでした",
    );
    expect(reset).toHaveBeenCalledWith(binding.browser, binding.generation);
  });
  it("待機期間中なら試行を開始できない", async () => {
    const binding = beginLocal();
    attempts.resetBrowserAttempt(binding.browser, binding.generation, Date.now() + 60_000);
    await expect(beginDevelopmentSession()).rejects.toThrow(
      "開発用の認証試行を開始できませんでした",
    );
  });
  // sample:end
});

describe("storeBoundSession", () => {
  it("ブラウザが一致しない場合は Cookie を発行しない", async () => {
    expect(
      await storeBoundSession(record, { browser: "other", generation: "generation" }, "running"),
    ).toBe(false);
    expect(cookieStore.set).not.toHaveBeenCalled();
  });
  it("登録を待つ身元を現在の世代に関連付けて保存する", async () => {
    const binding = beginLocal();
    resolver.seal.mockResolvedValue("pending-cookie");
    const registration = { ...record, session: { ...pending, registration: "eligible" as const } };
    expect(await storeBoundSession(registration, binding, "running")).toBe(true);
    expect(resolver.seal).toHaveBeenCalledWith({ ...registration, binding });
    expect(cookieStore.set).toHaveBeenCalledExactlyOnceWith(
      "auth_session",
      "pending-cookie",
      expect.objectContaining({ httpOnly: true, maxAge: expect.any(Number) }),
    );
    expect(attempts.currentSessionBinding(binding, "pending")).toBe(true);
  });

  it("通常の身元を現在の世代に関連付け、終了した世代からの保存は拒む", async () => {
    const binding = beginLocal();
    resolver.seal.mockResolvedValue("session-cookie");

    await expect(storeBoundSession(record, binding, "running")).resolves.toBe(true);
    expect(attempts.currentSessionBinding(binding, "active")).toBe(true);
    expect(cookieStore.set).toHaveBeenCalledOnce();

    await expect(storeBoundSession(record, binding, "running")).resolves.toBe(false);
    expect(cookieStore.set).toHaveBeenCalledOnce();
  });
});

describe("discardBrowserSession", () => {
  it("従来の設定ではセッションと登録継続の参照だけを破棄する", async () => {
    expect(await discardBrowserSession()).toBe(true);
    expect(cookieStore.delete.mock.calls).toEqual([["auth_session"], ["auth_registration"]]);
  });
  // sample:begin
  it("世代が一致するときだけ試行を終了して認可要求も破棄する", async () => {
    const binding = beginLocal();
    expect(await discardBrowserSession("previous")).toBe(false);
    expect(cookieStore.delete).not.toHaveBeenCalled();
    expect(await discardBrowserSession(binding.generation)).toBe(true);
    expect(cookieStore.delete.mock.calls).toEqual([
      ["auth_session"],
      ["auth_registration"],
      ["auth_tx"],
    ]);
    expect(attempts.currentSessionBinding(binding, "running")).toBe(false);
  });
  // sample:end
});
