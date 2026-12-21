import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const { signOut } = vi.hoisted(() => ({ signOut: vi.fn() }));
const { clearCartSession } = vi.hoisted(() => ({ clearCartSession: vi.fn() })); // sample:line

const { browserAttemptContext, matchesLocalAuthOrigin, ownedSignInEnabled } = vi.hoisted(() => ({
  browserAttemptContext: vi.fn(),
  matchesLocalAuthOrigin: vi.fn(),
  ownedSignInEnabled: vi.fn(),
}));

vi.mock("@/adapters/server/auth/session", () => ({
  browserAttemptContext,
  matchesLocalAuthOrigin,
  ownedSignInEnabled,
  signOut,
}));
vi.mock("@/adapters/server/api/cart-session", () => ({ clearCartSession })); // sample:line

function logout(): Request {
  return new Request("http://localhost:3000/api/auth/logout", { method: "POST" });
}

const IDP_LOGOUT = "https://idp.example.test/oidc/logout?id_token_hint=token";

beforeEach(() => {
  vi.resetAllMocks();
  ownedSignInEnabled.mockReturnValue(false);
  matchesLocalAuthOrigin.mockReturnValue(true);
  signOut.mockResolvedValue(null);
  clearCartSession.mockResolvedValue(undefined); // sample:line
});

describe("POST", () => {
  // ----- 正常系 -----
  it("session を破棄する", async () => {
    await POST(logout());

    expect(signOut).toHaveBeenCalled();
  });

  // sample:begin
  it("ゲストのカートの識別子も破棄する", async () => {
    await POST(logout());

    expect(clearCartSession).toHaveBeenCalledOnce();
  });
  // sample:end

  it("現行フォームでだけ対象世代をログアウトする", async () => {
    ownedSignInEnabled.mockReturnValue(true);
    browserAttemptContext.mockResolvedValue({
      formKey: "current-form",
      generation: "current-generation",
    });
    function form(formKey: string) {
      return new Request("http://localhost:3000/api/auth/logout", {
        method: "POST",
        body: new URLSearchParams({ formKey }),
      });
    }

    const stale = await POST(form("old-form"));
    expect(stale.headers.get("location")).toBe("http://localhost:3000/login");
    expect(signOut).not.toHaveBeenCalled();
    expect(clearCartSession).not.toHaveBeenCalled(); // sample:line

    const current = await POST(form("current-form"));
    expect(current.status).toBe(303);
    expect(signOut).toHaveBeenCalledWith("current-generation");
    expect(clearCartSession).toHaveBeenCalledOnce(); // sample:line
  });

  it("IdP のログアウトへ送り出す", async () => {
    signOut.mockResolvedValue(IDP_LOGOUT);

    const response = await POST(logout());

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(IDP_LOGOUT);
  });

  it("終わらせる口を持たない IdP ならトップへ戻す", async () => {
    const response = await POST(logout());

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("http://localhost:3000/");
  });

  // ----- 異常系 -----
  it("送り先を組み立てられなくてもトップへ戻す", async () => {
    signOut.mockRejectedValue(new Error("IdP が応答しません"));

    const response = await POST(logout());

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("http://localhost:3000/");
  });
  it("所有ログインを使う場合は別の origin からセッションを破棄できない", async () => {
    ownedSignInEnabled.mockReturnValue(true);
    matchesLocalAuthOrigin.mockReturnValue(false);

    expect((await POST(logout())).status).toBe(403);
    expect(signOut).not.toHaveBeenCalled();
  });

  it("所有ログインのフォームに必要な形式が無ければ破棄しない", async () => {
    ownedSignInEnabled.mockReturnValue(true);
    expect((await POST(logout())).status).toBe(415);
    expect(signOut).not.toHaveBeenCalled();
  });

  it("所有ログインの試行が無ければログイン画面へ戻す", async () => {
    ownedSignInEnabled.mockReturnValue(true);
    browserAttemptContext.mockResolvedValue(null);
    const result = await POST(
      new Request("http://localhost:3000/api/auth/logout", {
        method: "POST",
        body: new URLSearchParams({ formKey: "old" }),
      }),
    );
    expect(result.headers.get("location")).toBe("http://localhost:3000/login");
    expect(signOut).not.toHaveBeenCalled();
  });

  it("ログアウトのフォームに余分な項目があれば拒否する", async () => {
    ownedSignInEnabled.mockReturnValue(true);
    browserAttemptContext.mockResolvedValue({ formKey: "valid", generation: "generation" });
    const result = await POST(
      new Request("http://localhost:3000/api/auth/logout", {
        method: "POST",
        body: new URLSearchParams({ formKey: "valid", extra: "value" }),
      }),
    );
    expect(result.headers.get("location")).toBe("http://localhost:3000/login");
    expect(signOut).not.toHaveBeenCalled();
  });
});
