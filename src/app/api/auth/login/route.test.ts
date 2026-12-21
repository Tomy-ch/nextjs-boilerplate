import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createBrowserAttempt,
  readBrowserAttempt,
  resetBrowserAttempt,
} from "@/adapters/server/auth/sign-in-attempt";
import { GET } from "./route";

const browserAttemptContext = vi.hoisted(() => vi.fn());
const matchesLocalAuthOrigin = vi.hoisted(() => vi.fn());

// sample:begin
const relayOwnedSignIn = vi.hoisted(() => vi.fn());
vi.mock("@/adapters/server/auth/owned-sign-in", () => ({ relayOwnedSignIn }));
// sample:end

const startAuthorization = vi.hoisted(() => vi.fn());
const storeTransaction = vi.hoisted(() => vi.fn());
const ownedSignInEnabled = vi.hoisted(() => vi.fn());
const prepareBrowserAttempt = vi.hoisted(() => vi.fn());

vi.mock("@/adapters/server/auth/resolver", () => ({
  getSessionResolver: () => ({ startAuthorization }),
}));
vi.mock("@/adapters/server/auth/session", () => ({
  ownedSignInEnabled,
  prepareBrowserAttempt,
  browserAttemptContext,
  matchesLocalAuthOrigin,
  storeTransaction,
}));

const transaction = {
  state: "state-value",
  codeVerifier: "verifier-value",
  nonce: "nonce-value",
  returnUrl: "/settings",
};

beforeEach(() => {
  vi.resetAllMocks();
  browserAttemptContext.mockResolvedValue(null);
  matchesLocalAuthOrigin.mockReturnValue(true);
  ownedSignInEnabled.mockReturnValue(false);
  startAuthorization.mockResolvedValue({
    authorizationUrl: "https://idp.example.test/oidc/authorize?client_id=x",
    transaction,
  });
});

describe("GET", () => {
  // ----- 正常系 -----
  it("IdP の認可画面へ送る", async () => {
    const response = await GET(new Request("http://localhost:3000/api/auth/login"));

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "https://idp.example.test/oidc/authorize?client_id=x",
    );
  });

  it("現行フォームからだけ連携ログインを開始し、その世代を一時状態へ保存する", async () => {
    ownedSignInEnabled.mockReturnValue(true);
    const browser = createBrowserAttempt();
    if (browser === null) throw new Error("ブラウザ参照を発行できませんでした");
    prepareBrowserAttempt.mockResolvedValue(browser);
    const key = readBrowserAttempt(browser)?.formKey ?? "";
    const form = new URL("http://localhost:3000/api/auth/login");
    form.searchParams.set("formKey", key);

    const response = await GET(new Request(form));

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "https://idp.example.test/oidc/authorize?client_id=x",
    );
    expect(storeTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        binding: { browser, generation: readBrowserAttempt(browser)?.generation },
      }),
    );

    const staleResponse = await GET(new Request(form));
    expect(staleResponse.headers.get("location")).toBe("http://localhost:3000/login");
    expect(startAuthorization).toHaveBeenCalledOnce();
    expect(storeTransaction).toHaveBeenCalledOnce();
  });

  it("復帰先を認可要求へ渡す", async () => {
    await GET(new Request("http://localhost:3000/api/auth/login?returnUrl=%2Faccount"));

    expect(startAuthorization).toHaveBeenCalledWith("/account");
  });

  it("一時状態を保存してから送り出す", async () => {
    await GET(new Request("http://localhost:3000/api/auth/login"));

    expect(storeTransaction).toHaveBeenCalledWith({ ...transaction, hasReturnUrl: false });
  });

  it("復帰先が無ければルートへ戻す前提で組む", async () => {
    await GET(new Request("http://localhost:3000/api/auth/login"));

    expect(startAuthorization).toHaveBeenCalledWith("/");
  });

  it.each(["prepare=1", ""])("準備後は復帰先を付けてログインへ戻す (%s)", async (query) => {
    ownedSignInEnabled.mockReturnValue(true);
    prepareBrowserAttempt.mockResolvedValue("browser");
    const response = await GET(
      new Request(`http://localhost:3000/api/auth/login?returnUrl=%2Faccount&${query}`),
    );
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/login?returnUrl=%2Faccount",
    );
    expect(startAuthorization).not.toHaveBeenCalled();
  });

  it("登録待ちなら認可を開始せず登録画面へ送る", async () => {
    ownedSignInEnabled.mockReturnValue(true);
    prepareBrowserAttempt.mockResolvedValue("browser");
    browserAttemptContext.mockResolvedValue({ stage: "pending" });
    const response = await GET(new Request("http://localhost:3000/api/auth/login"));
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("http://localhost:3000/onboarding");
    expect(startAuthorization).not.toHaveBeenCalled();
  });

  // ----- 異常系 -----
  it.each([
    { origin: false, site: "same-origin" },
    { origin: true, site: "cross-site" },
  ])("送信元の一致が $origin でサイトが $site なら試行を準備しない", async ({ origin, site }) => {
    ownedSignInEnabled.mockReturnValue(true);
    matchesLocalAuthOrigin.mockReturnValue(origin);
    const response = await GET(
      new Request("http://localhost:3000/api/auth/login", { headers: { "sec-fetch-site": site } }),
    );
    expect(response.status).toBe(403);
    expect(prepareBrowserAttempt).not.toHaveBeenCalled();
  });

  it("試行を準備できなければ 503 を返す", async () => {
    ownedSignInEnabled.mockReturnValue(true);
    prepareBrowserAttempt.mockResolvedValue(null);
    const response = await GET(new Request("http://localhost:3000/api/auth/login"));
    expect(response.status).toBe(503);
    expect(startAuthorization).not.toHaveBeenCalled();
  });

  it("認可要求の準備中に世代が変われば一時状態を保存しない", async () => {
    ownedSignInEnabled.mockReturnValue(true);
    const browser = createBrowserAttempt();
    if (browser === null) throw new Error("ブラウザ参照を発行できませんでした");
    prepareBrowserAttempt.mockResolvedValue(browser);
    const form = new URL("http://localhost:3000/api/auth/login");
    form.searchParams.set("formKey", readBrowserAttempt(browser)?.formKey ?? "");
    startAuthorization.mockImplementationOnce(async () => {
      resetBrowserAttempt(browser);
      return { authorizationUrl: "https://idp.example.test/oidc/authorize", transaction };
    });
    const response = await GET(new Request(form));
    expect(startAuthorization).toHaveBeenCalledOnce();
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("http://localhost:3000/login");
    expect(storeTransaction).not.toHaveBeenCalled();
  });

  it("外部 URL の復帰先を落とす", async () => {
    await GET(
      new Request("http://localhost:3000/api/auth/login?returnUrl=https%3A%2F%2Fevil.example.test"),
    );

    expect(startAuthorization).toHaveBeenCalledWith("/");
  });

  it("IdP へ到達できなければログインへ戻して再試行させる", async () => {
    startAuthorization.mockRejectedValue(new Error("IdP へ到達できません"));

    const response = await GET(
      new Request("http://localhost:3000/api/auth/login?returnUrl=%2Faccount"),
    );
    const location = new URL(String(response.headers.get("location")));

    expect(response.status).toBe(302);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("returnUrl")).toBe("/account");
    expect(storeTransaction).not.toHaveBeenCalled();
  });

  it("一時状態を保存できなくても、認可画面へは送らない", async () => {
    storeTransaction.mockRejectedValue(new Error("cookie を置けません"));

    const response = await GET(new Request("http://localhost:3000/api/auth/login"));
    const location = new URL(String(response.headers.get("location")));

    expect(response.status).toBe(302);
    expect(location.pathname).toBe("/login");
  });

  it("戻すときに、始められなかった理由を載せる", async () => {
    startAuthorization.mockRejectedValue(new Error("IdP へ到達できません"));

    const response = await GET(new Request("http://localhost:3000/api/auth/login"));
    const location = new URL(String(response.headers.get("location")));

    expect(response.status).toBe(302);
    expect(location.searchParams.get("error")).toBe("unavailable");
  });
});

// sample:begin
describe("POST", () => {
  it("所有ログインにリクエストを一度だけ渡し応答をそのまま返す", async () => {
    const { POST } = await import("./route");
    const request = new Request("http://localhost:3000/api/auth/login", { method: "POST" });
    const response = Response.redirect("http://localhost:3000/account", 303);
    relayOwnedSignIn.mockResolvedValue(response);

    await expect(POST(request)).resolves.toBe(response);
    expect(relayOwnedSignIn).toHaveBeenCalledOnce();
    expect(relayOwnedSignIn.mock.calls[0]?.[0]).toBe(request);
  });
});
// sample:end
