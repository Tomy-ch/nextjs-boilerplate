import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAppError } from "@/errors/app-error"; // sample:line
import { ErrorKind } from "@/errors/error-kind"; // sample:line
import { SESSION_ROLE } from "@/model/session";
import {
  GET,
  POST, // sample:line
} from "./route";

const completeAuthorization = vi.hoisted(() => vi.fn());
const storeSession = vi.hoisted(() => vi.fn());
const takeTransaction = vi.hoisted(() => vi.fn());
const clearSession = vi.hoisted(() => vi.fn());
const ownedSignInEnabled = vi.hoisted(() => vi.fn());
const storeBoundSession = vi.hoisted(() => vi.fn());
// sample:begin
const verifyRegistrationSession = vi.hoisted(() => vi.fn());
const browserAttemptContext = vi.hoisted(() => vi.fn());
const discardBrowserSession = vi.hoisted(() => vi.fn());
const redirectUri = vi.hoisted(() => vi.fn());
const activateRegistrationSession = vi.hoisted(() => vi.fn());
const fetchPendingRegistrationStatus = vi.hoisted(() => vi.fn());
const fetchSessionRole = vi.hoisted(() => vi.fn());
// sample:end
const mergeGuestCart = vi.hoisted(() => vi.fn()); // sample:line
const logger = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn() }));

vi.mock("@/adapters/server/auth/resolver", () => ({
  getSessionResolver: () => ({ completeAuthorization }),
}));
vi.mock("@/adapters/server/auth/session", () => ({
  clearSession,
  ownedSignInEnabled,
  browserAttemptContext, // sample:line
  discardBrowserSession, // sample:line
  getAuthRedirectOrigin: () => new URL(redirectUri()).origin, // sample:line
  storeBoundSession,
  storeSession,
  takeTransaction,
  verifyRegistrationSession, // sample:line
  activateRegistrationSession, // sample:line
}));
// sample:begin
vi.mock("@/adapters/server/api/users", () => ({ fetchPendingRegistrationStatus }));
vi.mock("@/adapters/server/api/user-roles", () => ({ fetchSessionRole }));
vi.mock("@/adapters/server/api/cart", () => ({ mergeGuestCart }));
// sample:end
vi.mock("@/logging/logging.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/logging/logging.server")>()),
  getLogger: () => logger,
}));

const transaction = {
  state: "state-value",
  codeVerifier: "verifier-value",
  nonce: "nonce-value",
  returnUrl: "/account",
};

const record = {
  session: {
    userId: "user-1",
    role: SESSION_ROLE.user,
    expiresAt: new Date("2026-08-14T01:00:00.000Z"),
  },
  accessToken: "access-token",
  idToken: "id-token",
};

function callback(query: string): Request {
  return new Request(`http://localhost:3000/api/auth/callback${query}`);
}

beforeEach(() => {
  vi.resetAllMocks();
  ownedSignInEnabled.mockReturnValue(false);
  storeBoundSession.mockResolvedValue(true);
  browserAttemptContext.mockResolvedValue(null); // sample:line
  redirectUri.mockReturnValue("http://localhost:3000/api/auth/callback"); // sample:line
  takeTransaction.mockResolvedValue(transaction);
  completeAuthorization.mockResolvedValue(record);
  mergeGuestCart.mockResolvedValue(null); // sample:line
});

describe("GET", () => {
  // ----- 正常系 -----
  it("認可コードを交換して session を保存する", async () => {
    await GET(callback("?code=authorization-code&state=state-value"));

    expect(completeAuthorization).toHaveBeenCalledWith({
      code: "authorization-code",
      state: "state-value",
      transaction,
    });
    expect(storeSession).toHaveBeenCalledWith(record);
  });

  it("世代と結び付かない試行では、交換より前に既存の session を破棄し終える", async () => {
    const steps: string[] = [];
    clearSession.mockImplementation(async () => {
      await Promise.resolve();
      steps.push("破棄");
    });
    completeAuthorization.mockImplementation(async () => {
      steps.push("交換");
      return record;
    });

    await GET(callback("?code=authorization-code&state=state-value"));

    expect(steps).toEqual(["破棄", "交換"]);
  });

  it("世代と結び付いた試行では、既存の session を破棄しない", async () => {
    ownedSignInEnabled.mockReturnValue(true);
    const binding = { browser: "browser-reference", generation: "current-generation" };
    takeTransaction.mockResolvedValue({ ...transaction, binding });

    await GET(callback("?code=authorization-code&state=state-value"));

    expect(storeBoundSession).toHaveBeenCalledOnce();
    expect(clearSession).not.toHaveBeenCalled();
  });

  // sample:begin
  it("登録前のログインではカートを引き継がない", async () => {
    completeAuthorization.mockResolvedValue({
      ...record,
      session: {
        ...record.session,
        role: null,
        attempt: "attempt-1",
        returnUrl: "/checkout",
        registration: "eligible",
      },
    });
    const response = await GET(callback("?code=authorization-code&state=state-value"));

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("http://localhost:3000/onboarding");
    expect(storeSession).toHaveBeenCalledWith({
      ...record,
      session: {
        ...record.session,
        role: null,
        attempt: "attempt-1",
        returnUrl: "/checkout",
        registration: "eligible",
      },
    });
    expect(mergeGuestCart).not.toHaveBeenCalled();
  });

  it("session を確立した後に、ゲストのカートを引き継ぐ", async () => {
    await GET(callback("?code=authorization-code&state=state-value"));

    expect(mergeGuestCart).toHaveBeenCalledOnce();
  });

  it.each([
    { clampedProductIds: ["p-1"], droppedProductIds: [], counts: { clamped: 1, dropped: 0 } },
    { clampedProductIds: [], droppedProductIds: ["p-2"], counts: { clamped: 0, dropped: 1 } },
  ])("引き継げなかった明細があれば $counts を記録に残す", async ({ counts, ...merged }) => {
    mergeGuestCart.mockResolvedValue(merged);

    await GET(callback("?code=authorization-code&state=state-value"));

    expect(logger.info).toHaveBeenCalledWith(expect.any(String), counts);
  });

  it("すべて引き継げたときは記録を残さない", async () => {
    mergeGuestCart.mockResolvedValue({ clampedProductIds: [], droppedProductIds: [] });

    await GET(callback("?code=authorization-code&state=state-value"));

    expect(logger.info).not.toHaveBeenCalled();
  });
  // sample:end

  it("元の画面へ戻す", async () => {
    const response = await GET(callback("?code=authorization-code&state=state-value"));

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("http://localhost:3000/account");
  });

  it("現在の state で取得した世代と一致するときだけ callback の結果を保存する", async () => {
    ownedSignInEnabled.mockReturnValue(true);
    const binding = { browser: "browser-reference", generation: "current-generation" };
    takeTransaction.mockResolvedValue({ ...transaction, binding });

    const response = await GET(callback("?code=authorization-code&state=state-value"));

    expect(takeTransaction).toHaveBeenCalledWith("state-value");
    expect(storeBoundSession).toHaveBeenCalledWith(record, binding, "running");
    expect(storeSession).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBe("http://localhost:3000/account");
  });

  // ----- 異常系 -----
  it("認可コードが無ければログインへ戻す", async () => {
    const response = await GET(callback("?state=state-value"));

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("http://localhost:3000/login");
    expect(completeAuthorization).not.toHaveBeenCalled();
  });

  it.each([
    {
      name: "認可コードの無い",
      query: "?state=state-value",
      stored: transaction,
      detail: { hasCode: false, hasState: true, hasTransaction: true },
    },
    {
      name: "state の無い",
      query: "?code=authorization-code",
      stored: transaction,
      detail: { hasCode: true, hasState: false, hasTransaction: true },
    },
    {
      name: "state の一致しない",
      query: "?code=authorization-code&state=old-state",
      stored: transaction,
      detail: { hasCode: true, hasState: true, hasTransaction: true },
    },
    {
      name: "一時状態の無い",
      query: "?code=authorization-code&state=state-value",
      stored: null,
      detail: { hasCode: true, hasState: true, hasTransaction: false },
    },
  ])(
    "$name 応答は、session に触れずログインへ戻し、何が欠けたかを記録に残す",
    async ({ query, stored, detail }) => {
      takeTransaction.mockResolvedValue(stored);

      const response = await GET(callback(query));

      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe("http://localhost:3000/login");
      expect(clearSession).not.toHaveBeenCalled();
      expect(completeAuthorization).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledExactlyOnceWith(expect.any(String), detail);
    },
  );

  it("一時状態が無ければ交換しない", async () => {
    takeTransaction.mockResolvedValue(null);

    const response = await GET(callback("?code=authorization-code&state=state-value"));

    expect(response.headers.get("location")).toBe("http://localhost:3000/login");
    expect(completeAuthorization).not.toHaveBeenCalled();
  });

  it.each(["?code=authorization-code", "?code=authorization-code&state=old-state"])(
    "連携先から戻った際に現在の state を確認できなければ交換しない",
    async (query) => {
      ownedSignInEnabled.mockReturnValue(true);
      const response = await GET(callback(query));

      expect(response.headers.get("location")).toBe("http://localhost:3000/login");
      expect(takeTransaction).toHaveBeenCalledWith(
        new URL(callback(query).url).searchParams.get("state") ?? undefined,
      );
      expect(completeAuthorization).not.toHaveBeenCalled();
    },
  );

  it("交換に失敗すればログインへ戻し、理由を持ち出さない", async () => {
    completeAuthorization.mockRejectedValue(new Error("state が一致しません"));

    const response = await GET(callback("?code=authorization-code&state=state-value"));

    expect(completeAuthorization).toHaveBeenCalledOnce();

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("http://localhost:3000/login");
    expect(storeSession).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledExactlyOnceWith(expect.any(String), {
      cause: "Error: state が一致しません",
    });
  });

  it("交換に失敗しても、それまでの session は破棄されている", async () => {
    completeAuthorization.mockRejectedValue(new Error("state が一致しません"));

    await GET(callback("?code=authorization-code&state=state-value"));

    expect(clearSession).toHaveBeenCalledOnce();
  });

  it("既存の session を破棄できなければ、交換せずログインへ戻す", async () => {
    clearSession.mockRejectedValue(new Error("cookie を書けません"));

    const response = await GET(callback("?code=authorization-code&state=state-value"));

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("http://localhost:3000/login");
    expect(completeAuthorization).not.toHaveBeenCalled();
    expect(storeSession).not.toHaveBeenCalled();
  });

  it("世代と結び付いた試行の交換に失敗しても、既存の session を破棄しない", async () => {
    ownedSignInEnabled.mockReturnValue(true);
    const binding = { browser: "browser-reference", generation: "current-generation" };
    takeTransaction.mockResolvedValue({ ...transaction, binding });
    completeAuthorization.mockRejectedValue(new Error("交換に失敗しました"));

    const response = await GET(callback("?code=authorization-code&state=state-value"));

    expect(response.headers.get("location")).toBe("http://localhost:3000/login");
    expect(clearSession).not.toHaveBeenCalled();
    expect(storeBoundSession).not.toHaveBeenCalled();
  });

  // sample:begin
  it("カートを引き継げなくてもログインは成功させる", async () => {
    mergeGuestCart.mockRejectedValue(new Error("上流が応答しません"));

    const response = await GET(callback("?code=authorization-code&state=state-value"));

    expect(response.headers.get("location")).toBe("http://localhost:3000/account");
    expect(logger.warn).toHaveBeenCalled();
  });

  it("記録そのものが失敗してもログインは成功させる", async () => {
    mergeGuestCart.mockRejectedValue(new Error("上流が応答しません"));
    logger.warn.mockImplementation(() => {
      throw new Error("logger は初期化されていません");
    });

    const response = await GET(callback("?code=authorization-code&state=state-value"));

    expect(response.headers.get("location")).toBe("http://localhost:3000/account");
  });
  // sample:end

  it("callback のロール照会後に世代が変わったら以前の認証結果は使わない", async () => {
    ownedSignInEnabled.mockReturnValue(true);
    const binding = { browser: "browser-reference", generation: "older-generation" };
    takeTransaction.mockResolvedValue({ ...transaction, binding });
    storeBoundSession.mockResolvedValue(false);

    const response = await GET(callback("?code=authorization-code&state=state-value"));

    expect(storeBoundSession).toHaveBeenCalledWith(record, binding, "running");
    expect(storeSession).not.toHaveBeenCalled();
    expect(mergeGuestCart).not.toHaveBeenCalled(); // sample:line
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("http://localhost:3000/login");
  });

  it("一時状態の復帰先が外部 URL でも自分の中へ戻す", async () => {
    takeTransaction.mockResolvedValue({ ...transaction, returnUrl: "https://evil.example.test" });

    const response = await GET(callback("?code=authorization-code&state=state-value"));

    expect(response.headers.get("location")).toBe("http://localhost:3000/");
  });
});

// sample:begin
describe("POST", () => {
  const pending = {
    ...record.session,
    role: null,
    registration: "eligible",
    attempt: "attempt-1",
    returnUrl: "/checkout",
  };

  function continuation(attempt = pending.attempt, origin = "http://localhost:3000") {
    return new Request("http://localhost:3000/api/auth/callback", {
      method: "POST",
      headers: { origin },
      body: new URLSearchParams({ attempt }),
    });
  }

  beforeEach(() => {
    verifyRegistrationSession.mockReset().mockResolvedValue(pending);
    activateRegistrationSession.mockReset().mockResolvedValue("/checkout");
    fetchPendingRegistrationStatus.mockReset().mockResolvedValue("registered");
    fetchSessionRole.mockReset().mockResolvedValue(SESSION_ROLE.user);
    logger.warn.mockReset();
  });

  // ----- 正常系 -----
  it("同じ試みの登録を確認してから通常セッションにし、カートを引き継ぐ", async () => {
    const response = await POST(continuation());

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("http://localhost:3000/checkout");
    expect(activateRegistrationSession).toHaveBeenCalledWith("attempt-1", SESSION_ROLE.user);
    expect(mergeGuestCart).toHaveBeenCalledWith("attempt-1");
    expect(activateRegistrationSession.mock.invocationCallOrder[0]).toBeLessThan(
      mergeGuestCart.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("登録を終えた後の復帰先が外部 URL でも、自分の中へ戻す", async () => {
    activateRegistrationSession.mockResolvedValue("https://evil.example.test");

    const response = await POST(continuation());

    expect(response.headers.get("location")).toBe("http://localhost:3000/");
  });

  it("公開 URL からの送信はリバースプロキシ配下でも継続する", async () => {
    redirectUri.mockReturnValue("https://shop.example.test/api/auth/callback");

    const response = await POST(continuation("attempt-1", "https://shop.example.test"));

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://shop.example.test/checkout");
    expect(activateRegistrationSession).toHaveBeenCalledWith("attempt-1", SESSION_ROLE.user);
  });

  // ----- 異常系 -----
  it("別の origin と別の試みの送信は本人情報を引かない", async () => {
    expect((await POST(continuation("attempt-1", "http://other.example.test"))).status).toBe(403);
    expect((await POST(continuation("attempt-2"))).headers.get("location")).toBe(
      "http://localhost:3000/login",
    );
    expect(fetchPendingRegistrationStatus).not.toHaveBeenCalled();
    expect(activateRegistrationSession).not.toHaveBeenCalled();
  });

  it.each([
    { name: "フォーム以外の形式", type: "application/json", body: "{}", status: 415 },
    {
      name: "8193 バイトの本文",
      type: "application/x-www-form-urlencoded",
      body: `attempt=${"a".repeat(8_185)}`,
      status: 413,
    },
  ])("$name は登録状態を照会せず $status で拒否する", async ({ type, body, status }) => {
    const response = await POST(
      new Request("http://localhost:3000/api/auth/callback", {
        method: "POST",
        headers: { origin: "http://localhost:3000", "content-type": type },
        body,
      }),
    );

    expect(response.status).toBe(status);
    expect(verifyRegistrationSession).not.toHaveBeenCalled();
    expect(fetchPendingRegistrationStatus).not.toHaveBeenCalled();
  });

  it("未登録のままならロールを取得しない", async () => {
    fetchPendingRegistrationStatus.mockResolvedValue("eligible");

    expect((await POST(continuation())).headers.get("location")).toBe(
      "http://localhost:3000/onboarding",
    );
    expect(fetchSessionRole).not.toHaveBeenCalled();
  });

  it("通常セッションへの切り替えに失敗したらカートを引き継がない", async () => {
    activateRegistrationSession.mockResolvedValue(null);

    const response = await POST(continuation());

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("http://localhost:3000/login");
    expect(mergeGuestCart).not.toHaveBeenCalled();
  });

  it("ロール取得で認証が失効した場合は対象世代を破棄し復帰先付きでログインへ戻す", async () => {
    browserAttemptContext.mockResolvedValue({ generation: "current-generation" });
    fetchSessionRole.mockRejectedValue(createAppError(ErrorKind.UNAUTHENTICATED));

    const response = await POST(continuation());

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/login?returnUrl=%2Fcheckout",
    );
    expect(discardBrowserSession).toHaveBeenCalledWith("current-generation");
    expect(clearSession).not.toHaveBeenCalled();
    expect(mergeGuestCart).not.toHaveBeenCalled();
  });

  it("認証が失効したときの復帰先が外部 URL なら、ログインへ渡さない", async () => {
    verifyRegistrationSession.mockResolvedValue({
      ...pending,
      returnUrl: "https://evil.example.test",
    });
    fetchSessionRole.mockRejectedValue(createAppError(ErrorKind.UNAUTHENTICATED));

    const response = await POST(continuation());

    expect(response.headers.get("location")).toBe("http://localhost:3000/login?returnUrl=%2F");
  });

  it("同じ項目が重複する継続フォームは照会しない", async () => {
    const response = await POST(
      new Request("http://localhost:3000/api/auth/callback", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
        body: new URLSearchParams([
          ["attempt", "attempt-1"],
          ["attempt", "attempt-1"],
        ]),
      }),
    );

    expect(response.status).toBe(400);
    expect(verifyRegistrationSession).not.toHaveBeenCalled();
  });

  it("ロール取得に失敗したら登録をやり直さず継続できる", async () => {
    fetchSessionRole.mockRejectedValue(new Error("GBP unavailable"));

    expect((await POST(continuation())).headers.get("location")).toBe(
      "http://localhost:3000/onboarding?retry=1",
    );
    expect(activateRegistrationSession).not.toHaveBeenCalled();
    expect(mergeGuestCart).not.toHaveBeenCalled();
  });
  it("異なる余分な項目があるフォームは登録状態を照会せず拒否する", async () => {
    const response = await POST(
      new Request("http://localhost:3000/api/auth/callback", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
        body: new URLSearchParams({ attempt: "attempt-1", extra: "fixture" }),
      }),
    );
    expect(response.status).toBe(400);
    expect(verifyRegistrationSession).not.toHaveBeenCalled();
  });

  it("登録用セッションが無ければログインへ戻す", async () => {
    verifyRegistrationSession.mockResolvedValue(null);

    const response = await POST(continuation());

    expect(response.headers.get("location")).toBe("http://localhost:3000/login");
    expect(fetchPendingRegistrationStatus).not.toHaveBeenCalled();
  });

  it("世代管理なしで認証が失効したら登録セッションを破棄する", async () => {
    fetchSessionRole.mockRejectedValue(createAppError(ErrorKind.UNAUTHENTICATED));

    const response = await POST(continuation());

    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/login?returnUrl=%2Fcheckout",
    );
    expect(clearSession).toHaveBeenCalledOnce();
    expect(discardBrowserSession).not.toHaveBeenCalled();
  });
});
// sample:end
