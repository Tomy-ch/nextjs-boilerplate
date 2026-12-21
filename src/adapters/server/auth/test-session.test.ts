import { beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_ROLE } from "@/model/session";

import { discardTestSession, issueTestSession } from "./test-session";

const {
  clearSession,
  storeSession,
  storeBoundSession,
  ownedSignInEnabled,
  browserAttemptContext,
  discardBrowserSession,
} = vi.hoisted(() => ({
  storeBoundSession: vi.fn(),
  ownedSignInEnabled: vi.fn(() => false),
  browserAttemptContext: vi.fn(),
  discardBrowserSession: vi.fn(),
  clearSession: vi.fn(),
  storeSession: vi.fn(),
}));

vi.mock("./session", () => ({
  clearSession,
  storeSession,
  storeBoundSession,
  ownedSignInEnabled,
  browserAttemptContext,
  discardBrowserSession,
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("issueTestSession", () => {
  const spec = { subject: "dev-user", role: SESSION_ROLE.user, expiresInSeconds: 120 };
  const binding = { browser: "browser", generation: "generation" };
  // ----- 正常系 -----
  it("世代を指定した場合は開発用の記録として開始済みの試行を確定する", async () => {
    storeBoundSession.mockResolvedValueOnce(true);
    await issueTestSession(spec, binding);
    expect(storeBoundSession).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        source: "development",
        session: expect.objectContaining({ userId: spec.subject, role: spec.role }),
      }),
      binding,
      "running",
    );
    expect(storeSession).not.toHaveBeenCalled();
  });

  it("試行を確定できない場合は通常の発行に切り替えず失効を通知する", async () => {
    storeBoundSession.mockResolvedValueOnce(false);
    await expect(issueTestSession(spec, binding)).rejects.toThrow("開発用の認証試行が失効しました");
    expect(storeSession).not.toHaveBeenCalled();
  });

  it("組み立てた session を cookie へ載せる", async () => {
    await issueTestSession({
      subject: "user-jane-smith",
      role: SESSION_ROLE.admin,
      expiresInSeconds: 3600,
    });

    expect(storeSession.mock.calls[0]?.[0].session).toMatchObject({
      userId: "user-jane-smith",
      role: SESSION_ROLE.admin,
    });
  });
});

describe("discardTestSession", () => {
  // ----- 正常系 -----
  it("通常の session と同じ破棄処理で登録継続用の参照も破棄する", async () => {
    await discardTestSession();

    expect(clearSession).toHaveBeenCalledOnce();
  });

  it("世代管理が有効な場合は現在の試行の世代を指定して破棄する", async () => {
    ownedSignInEnabled.mockReturnValueOnce(true);
    browserAttemptContext.mockResolvedValueOnce({ generation: "current" });
    await discardTestSession();
    expect(discardBrowserSession).toHaveBeenCalledExactlyOnceWith("current");
    expect(clearSession).not.toHaveBeenCalled();
  });

  it("session の書き込みを呼ばない", async () => {
    await discardTestSession();

    expect(storeSession).not.toHaveBeenCalled();
  });
});
