import { beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_ROLE } from "@/model/session";

import { discardTestSession, issueTestSession } from "./test-session";

const { clearSession, storeSession } = vi.hoisted(() => ({
  clearSession: vi.fn(),
  storeSession: vi.fn(),
}));

vi.mock("./session", () => ({ clearSession, storeSession, ownedSignInEnabled: () => false }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("issueTestSession", () => {
  // ----- 正常系 -----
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

  it("session の書き込みを呼ばない", async () => {
    await discardTestSession();

    expect(storeSession).not.toHaveBeenCalled();
  });
});
