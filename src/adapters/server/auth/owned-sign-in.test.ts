import { beforeEach, describe, expect, it, vi } from "vitest";
import { SignInRejection } from "../http/sign-in-client";
import { relayOwnedSignIn } from "./owned-sign-in";
import {
  advanceSessionBinding,
  beginBrowserAttempt,
  createBrowserAttempt,
  readBrowserAttempt,
  resetBrowserAttempt,
} from "./sign-in-attempt";

const mocks = vi.hoisted(() => ({
  localSignIn: vi.fn(),
  readBrowserCookie: vi.fn(),
  storeBoundSession: vi.fn(),
  startSignIn: vi.fn(),
  continueSignIn: vi.fn(),
  fetchInitialRegistrationStatus: vi.fn(),
}));

vi.mock("@/config/auth/auth.server", () => ({
  getAuthConfig: () => ({
    localSignIn: mocks.localSignIn(),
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

function request(
  fields: Record<string, string>,
  { url = "http://localhost:3000/api/auth/login", origin = "http://localhost:3000" } = {},
) {
  return new Request(url, {
    method: "POST",
    headers: { origin },
    body: new URLSearchParams(fields),
  });
}

let browser: string;

beforeEach(() => {
  vi.resetAllMocks();
  mocks.localSignIn.mockReturnValue({});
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
  // ----- 異常系 -----
  it("所有ログインを構成しない場合は認証口を閉じる", async () => {
    mocks.localSignIn.mockReturnValue(null);

    expect((await relayOwnedSignIn(credentials())).status).toBe(404);
    expect(mocks.readBrowserCookie).not.toHaveBeenCalled();
  });

  it.each([
    { url: "http://other.example.test/api/auth/login" },
    { origin: "http://other.example.test" },
  ])("設定した origin から外れた要求は拒否する", async (location) => {
    expect((await relayOwnedSignIn(request({}, location))).status).toBe(403);
    expect(mocks.readBrowserCookie).not.toHaveBeenCalled();
  });

  it("フォーム形式の要求だけを受け付ける", async () => {
    const plain = new Request("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { origin: "http://localhost:3000" },
      body: "text",
    });
    expect((await relayOwnedSignIn(plain)).status).toBe(415);
    expect(mocks.startSignIn).not.toHaveBeenCalled();
  });

  it("ブラウザ参照がなければ認証を中継しない", async () => {
    mocks.readBrowserCookie.mockResolvedValue(undefined);
    expect((await relayOwnedSignIn(credentials())).headers.get("location")).toContain(
      "error=expired",
    );
    expect(mocks.startSignIn).not.toHaveBeenCalled();
  });

  it("フォーム鍵がなければ認証を中継しない", async () => {
    expect(
      (await relayOwnedSignIn(request({ intent: "start" }))).headers.get("location"),
    ).toContain("error=expired");
    expect(mocks.startSignIn).not.toHaveBeenCalled();
  });

  it.each([
    ["pending", "http://localhost:3000/onboarding"],
    ["active", "http://localhost:3000/login?returnUrl=%2Fcheckout"],
  ] as const)("%s のセッションがあるときは資格情報を再送しない", async (stage, destination) => {
    const binding = beginBrowserAttempt(browser, "running");
    if (binding === null) throw new Error("試行を開始できませんでした");
    expect(advanceSessionBinding(binding, "running", stage)).toBe(true);

    expect((await relayOwnedSignIn(credentials("/checkout"))).headers.get("location")).toBe(
      destination,
    );
    expect(mocks.startSignIn).not.toHaveBeenCalled();
  });

  const invalidStartFields: { name: string; fields: Record<string, string> }[] = [
    { name: "ログイン ID なし", fields: {} },
    { name: "パスワードなし", fields: { loginId: "sample" } },
    { name: "余分な項目", fields: { loginId: "sample", password: "sample", extra: "input" } },
    { name: "空のログイン ID", fields: { loginId: "", password: "sample" } },
    { name: "長いログイン ID", fields: { loginId: "x".repeat(257), password: "sample" } },
    { name: "空のパスワード", fields: { loginId: "sample", password: "" } },
    { name: "長いパスワード", fields: { loginId: "sample", password: "x".repeat(257) } },
  ];

  it.each(invalidStartFields)("不完全な開始フォームを拒否する（$name）", async ({ fields }) => {
    const response = await relayOwnedSignIn(
      request({
        intent: "start",
        formKey: readBrowserAttempt(browser)?.formKey ?? "",
        ...fields,
      }),
    );

    expect(response.headers.get("location")).toContain("error=invalid-input");
    expect(mocks.startSignIn).not.toHaveBeenCalled();
  });

  it("開始済みのフォームから別の認証を開始しない", async () => {
    expect(beginBrowserAttempt(browser, "running")).not.toBeNull();
    expect((await relayOwnedSignIn(credentials())).headers.get("location")).toContain(
      "error=expired",
    );
    expect(mocks.startSignIn).not.toHaveBeenCalled();
  });

  it("やり直しは保存されていた復帰先に戻し、試行を更新する", async () => {
    mocks.startSignIn.mockResolvedValue({
      status: "challenge",
      continuation: "next",
      expiresAt: authenticated().expiresAt,
    });
    await relayOwnedSignIn(credentials("/checkout"));
    const previous = readBrowserAttempt(browser);
    const response = await relayOwnedSignIn(
      request({ intent: "reset", formKey: previous?.formKey ?? "" }),
    );
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/login?returnUrl=%2Fcheckout",
    );
    expect(readBrowserAttempt(browser)?.generation).not.toBe(previous?.generation);
  });

  it("継続値のない段階から認証コードを上流へ送らない", async () => {
    const key = readBrowserAttempt(browser)?.formKey ?? "";
    expect((await relayOwnedSignIn(code(key))).headers.get("location")).toContain("error=expired");
    expect(mocks.continueSignIn).not.toHaveBeenCalled();
  });

  it.each(["12345", "abcdef"])("六桁の数字でないコードを送信しない", async (invalid) => {
    const response = await relayOwnedSignIn(
      request({
        intent: "continue",
        formKey: readBrowserAttempt(browser)?.formKey ?? "",
        code: invalid,
      }),
    );
    expect(response.headers.get("location")).toContain("error=invalid-input");
    expect(mocks.continueSignIn).not.toHaveBeenCalled();
  });

  it("認証操作として宣言していないフォームは400を返す", async () => {
    expect(
      (await relayOwnedSignIn(request({ formKey: readBrowserAttempt(browser)?.formKey ?? "" })))
        .status,
    ).toBe(400);
  });

  it.each(["invalid", "2020-01-01T00:00:00Z"])(
    "有効期限 %s の認証結果を保存しない",
    async (expiresAt) => {
      mocks.startSignIn.mockResolvedValue({ ...authenticated(), expiresAt });

      expect((await relayOwnedSignIn(credentials())).headers.get("location")).toContain(
        "error=expired",
      );
      expect(mocks.storeBoundSession).not.toHaveBeenCalled();
    },
  );

  it("試行全体の期限後に上流から求められた追加入力を表示しない", async () => {
    vi.useFakeTimers();
    try {
      mocks.startSignIn.mockImplementation(async () => {
        vi.advanceTimersByTime(181_000);
        return { status: "challenge", continuation: "late", expiresAt: authenticated().expiresAt };
      });
      const response = await relayOwnedSignIn(credentials());
      expect(response.headers.get("location")).toContain("error=expired");
      expect(readBrowserAttempt(browser)?.stage).toBe("idle");
    } finally {
      vi.useRealTimers();
    }
  });

  it("利用不可と確認されたアカウントのセッションは保存しない", async () => {
    mocks.startSignIn.mockResolvedValue(authenticated());
    mocks.fetchInitialRegistrationStatus.mockResolvedValue("unavailable");
    expect((await relayOwnedSignIn(credentials())).headers.get("location")).toContain(
      "error=account-unavailable",
    );
    expect(mocks.storeBoundSession).not.toHaveBeenCalled();
  });

  it("登録済みの場合は明示した復帰先で保存し、現行世代が無効なら戻す", async () => {
    mocks.startSignIn.mockResolvedValue(authenticated());
    mocks.fetchInitialRegistrationStatus.mockResolvedValue("registered");
    mocks.storeBoundSession.mockResolvedValue(false);
    expect((await relayOwnedSignIn(credentials("/checkout"))).headers.get("location")).toContain(
      "error=expired",
    );
    expect(mocks.storeBoundSession.mock.calls[0]?.[0].session.returnUrl).toBe("/checkout");
  });

  it("分類できない上流障害は詳細をURLに載せない", async () => {
    mocks.startSignIn.mockRejectedValue(new Error("fixture-details"));
    const response = await relayOwnedSignIn(credentials());
    expect(response.headers.get("location")).toBe("http://localhost:3000/login?error=unavailable");
  });
  it("復帰先の指定なしで登録済みなら、通常セッションの復帰先はトップにする", async () => {
    mocks.startSignIn.mockResolvedValue(authenticated());
    mocks.fetchInitialRegistrationStatus.mockResolvedValue("registered");

    const response = await relayOwnedSignIn(credentials());

    expect(response.headers.get("location")).toBe("http://localhost:3000/onboarding");
    expect(mocks.storeBoundSession.mock.calls[0]?.[0].session.returnUrl).toBe("/");
  });

  it("試行を作れないときは上流へ中継せず一時的な障害として扱う", async () => {
    const form = credentials();
    const randomness = vi.spyOn(crypto, "getRandomValues").mockImplementationOnce(() => {
      throw new Error("fixture: randomness unavailable");
    });
    try {
      const response = await relayOwnedSignIn(form);
      expect(response.headers.get("location")).toBe(
        "http://localhost:3000/login?error=unavailable",
      );
      expect(mocks.startSignIn).not.toHaveBeenCalled();
    } finally {
      randomness.mockRestore();
    }
  });
});
