import { beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_ROLE } from "@/model/session";
import { GET, POST } from "./route"; // sample:line

const completeAuthorization = vi.hoisted(() => vi.fn());
const storeSession = vi.hoisted(() => vi.fn());
const takeTransaction = vi.hoisted(() => vi.fn());
const clearSession = vi.hoisted(() => vi.fn());
// sample:begin
const verifyRegistrationSession = vi.hoisted(() => vi.fn());
const activateRegistrationSession = vi.hoisted(() => vi.fn());
const fetchPendingRegistrationStatus = vi.hoisted(() => vi.fn());
const fetchSessionRole = vi.hoisted(() => vi.fn());
// sample:end
const mergeGuestCart = vi.hoisted(() => vi.fn()); // sample:line
const logger = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn() })); // sample:line

vi.mock("@/adapters/server/auth/resolver", () => ({
  getSessionResolver: () => ({ completeAuthorization }),
}));
vi.mock("@/adapters/server/auth/session", () => ({
  clearSession,
  ownedSignInEnabled: () => false,
  browserAttemptContext: async () => null,
  storeSession,
  takeTransaction,
  verifyRegistrationSession, // sample:line
  activateRegistrationSession, // sample:line
}));
// sample:begin
vi.mock("@/adapters/server/api/users", () => ({ fetchPendingRegistrationStatus }));
vi.mock("@/adapters/server/api/user-roles", () => ({ fetchSessionRole }));
vi.mock("@/adapters/server/api/cart", () => ({ mergeGuestCart }));
vi.mock("@/logging/logging.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/logging/logging.server")>()),
  getLogger: () => logger,
}));
// sample:end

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
  vi.clearAllMocks();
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

  // sample:begin
  it("session を確立した後に、ゲストのカートを引き継ぐ", async () => {
    await GET(callback("?code=authorization-code&state=state-value"));

    expect(mergeGuestCart).toHaveBeenCalledOnce();
  });

  it("引き継げなかった明細があれば記録に残す", async () => {
    mergeGuestCart.mockResolvedValue({ clampedProductIds: ["p-1"], droppedProductIds: [] });

    await GET(callback("?code=authorization-code&state=state-value"));

    expect(logger.info).toHaveBeenCalledWith(expect.any(String), { clamped: 1, dropped: 0 });
  });

  it("すべて引き継げたときは記録を残さない", async () => {
    mergeGuestCart.mockResolvedValue({ clampedProductIds: [], droppedProductIds: [] });

    await GET(callback("?code=authorization-code&state=state-value"));

    expect(logger.info).not.toHaveBeenCalled();
  });
  // sample:end

  it("元の画面へ戻す", async () => {
    const response = await GET(callback("?code=authorization-code&state=state-value"));

    expect(response.headers.get("location")).toBe("http://localhost:3000/account");
  });

  // ----- 異常系 -----
  it("認可コードが無ければログインへ戻す", async () => {
    const response = await GET(callback("?state=state-value"));

    expect(response.headers.get("location")).toBe("http://localhost:3000/login");
    expect(completeAuthorization).not.toHaveBeenCalled();
  });

  it("一時状態が無ければ交換しない", async () => {
    takeTransaction.mockResolvedValue(null);

    const response = await GET(callback("?code=authorization-code&state=state-value"));

    expect(response.headers.get("location")).toBe("http://localhost:3000/login");
    expect(completeAuthorization).not.toHaveBeenCalled();
  });

  it("交換に失敗すればログインへ戻し、理由を持ち出さない", async () => {
    completeAuthorization.mockRejectedValue(new Error("state が一致しません"));

    const response = await GET(callback("?code=authorization-code&state=forged"));

    expect(response.headers.get("location")).toBe("http://localhost:3000/login");
    expect(storeSession).not.toHaveBeenCalled();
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

  it("登録前のログインではカートを引き継がない", async () => {
    completeAuthorization.mockResolvedValue({ ...record, session: pending });
    const response = await GET(callback("?code=authorization-code&state=state-value"));

    expect(response.headers.get("location")).toBe("http://localhost:3000/onboarding");
    expect(storeSession).toHaveBeenCalledWith({ ...record, session: pending });
    expect(mergeGuestCart).not.toHaveBeenCalled();
  });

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

  it("別の origin と別の試みの送信は本人情報を引かない", async () => {
    expect((await POST(continuation("attempt-1", "http://other.example.test"))).status).toBe(403);
    expect((await POST(continuation("attempt-2"))).headers.get("location")).toBe(
      "http://localhost:3000/login",
    );
    expect(fetchPendingRegistrationStatus).not.toHaveBeenCalled();
    expect(activateRegistrationSession).not.toHaveBeenCalled();
  });

  it("未登録のままならロールを取得しない", async () => {
    fetchPendingRegistrationStatus.mockResolvedValue("eligible");

    expect((await POST(continuation())).headers.get("location")).toBe(
      "http://localhost:3000/onboarding",
    );
    expect(fetchSessionRole).not.toHaveBeenCalled();
  });

  it("ロール取得に失敗したら登録をやり直さず継続できる", async () => {
    fetchSessionRole.mockRejectedValue(new Error("GBP unavailable"));

    expect((await POST(continuation())).headers.get("location")).toBe(
      "http://localhost:3000/onboarding?retry=1",
    );
    expect(activateRegistrationSession).not.toHaveBeenCalled();
    expect(mergeGuestCart).not.toHaveBeenCalled();
  });
});
// sample:end
