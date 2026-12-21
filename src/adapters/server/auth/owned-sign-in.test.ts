import { beforeEach, describe, expect, it, vi } from "vitest";
import { SignInRejection } from "../http/sign-in-client";
import { relayOwnedSignIn } from "./owned-sign-in";
import {
  beginBrowserAttempt,
  createBrowserAttempt,
  readBrowserAttempt,
  resetBrowserAttempt,
} from "./sign-in-attempt";

const mocks = vi.hoisted(() => ({
  readBrowserCookie: vi.fn(),
  storeBoundSession: vi.fn(),
  startSignIn: vi.fn(),
  continueSignIn: vi.fn(),
  fetchInitialRegistrationStatus: vi.fn(),
}));

vi.mock("@/config/auth/auth.server", () => ({
  getAuthConfig: () => ({
    localSignIn: {},
    redirectUri: "http://localhost:3000/api/auth/callback",
  }),
}));
vi.mock("./session", () => ({
  readBrowserCookie: mocks.readBrowserCookie,
  storeBoundSession: mocks.storeBoundSession,
}));
vi.mock("../api/registration-status", () => ({
  fetchInitialRegistrationStatus: mocks.fetchInitialRegistrationStatus,
}));
vi.mock("../api/sign-ins", () => ({
  startSignIn: mocks.startSignIn,
  continueSignIn: mocks.continueSignIn,
}));

function request(fields: Record<string, string>) {
  return new Request("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: { origin: "http://localhost:3000" },
    body: new URLSearchParams(fields),
  });
}

let browser: string;

beforeEach(() => {
  vi.resetAllMocks();
  browser = createBrowserAttempt() ?? "";
  mocks.readBrowserCookie.mockResolvedValue(browser);
  mocks.storeBoundSession.mockResolvedValue(true);
  mocks.fetchInitialRegistrationStatus.mockResolvedValue("eligible");
});

function authenticated() {
  return {
    status: "authenticated",
    issuer: "https://issuer.example",
    subject: "subject",
    accessToken: "test-token",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  };
}

function code(formKey: string) {
  return request({ intent: "continue", formKey, code: "012345" });
}

function credentials(returnUrl?: string) {
  return request({
    intent: "start",
    formKey: readBrowserAttempt(browser)?.formKey ?? "",
    loginId: "fixture",
    password: "test-only",
    ...(returnUrl === undefined ? {} : { returnUrl }),
  });
}

describe("relayOwnedSignIn", () => {
  it("登録可能な認証結果を受けた時点では業務ロールを付けない", async () => {
    mocks.startSignIn.mockResolvedValue(authenticated());

    const response = await relayOwnedSignIn(credentials());

    expect(response.headers.get("location")).toBe("http://localhost:3000/onboarding");
    expect(mocks.fetchInitialRegistrationStatus).toHaveBeenCalledWith("test-token");
    expect(mocks.storeBoundSession).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "owned",
        session: expect.objectContaining({ role: null, returnUrl: "/mypage" }),
      }),
      expect.objectContaining({ browser }),
      "running",
    );
  });

  it("ログアウトにより無効になった試行の認証結果を破棄する", async () => {
    mocks.startSignIn.mockImplementation(async () => {
      expect(resetBrowserAttempt(browser)).toBe(true);
      expect(beginBrowserAttempt(browser, "running")).not.toBeNull();
      return authenticated();
    });

    expect((await relayOwnedSignIn(credentials())).headers.get("location")).toContain(
      "error=expired",
    );
    expect(mocks.fetchInitialRegistrationStatus).not.toHaveBeenCalled();
    expect(mocks.storeBoundSession).not.toHaveBeenCalled();
  });

  it("追加入力は新しいフォームで同じ試行を継続し、最初の復帰先を保持する", async () => {
    const expiresAt = authenticated().expiresAt;
    mocks.startSignIn.mockResolvedValue({ status: "challenge", continuation: "first", expiresAt });
    mocks.continueSignIn
      .mockResolvedValueOnce({ status: "challenge", continuation: "second", expiresAt })
      .mockResolvedValueOnce(authenticated());

    expect((await relayOwnedSignIn(credentials("/checkout?step=2"))).status).toBe(303);
    const [generation] = mocks.startSignIn.mock.calls[0] ?? [];
    const firstKey = readBrowserAttempt(browser)?.formKey ?? "";
    await relayOwnedSignIn(code(firstKey));

    const replayed = await relayOwnedSignIn(code(firstKey));
    expect(replayed.headers.get("location")).toContain("error=expired");
    expect(mocks.continueSignIn).toHaveBeenCalledTimes(1);

    const response = await relayOwnedSignIn(code(readBrowserAttempt(browser)?.formKey ?? ""));
    expect(mocks.continueSignIn.mock.calls).toEqual([
      [generation, "first", "012345"],
      [generation, "second", "012345"],
    ]);
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("http://localhost:3000/onboarding");
    expect(mocks.storeBoundSession.mock.calls[0]?.[0].session.returnUrl).toBe("/checkout?step=2");
  });

  it("GBP に指定された待機中は次の試行を送らない", async () => {
    mocks.startSignIn.mockRejectedValue(new SignInRejection("wait", Date.now() + 10_000));

    expect((await relayOwnedSignIn(credentials())).headers.get("location")).toContain("error=wait");
    expect((await relayOwnedSignIn(credentials())).headers.get("location")).toContain("error=wait");
    expect(mocks.startSignIn).toHaveBeenCalledOnce();
  });
});
