import "server-only";

import { cookies } from "next/headers";

import {
  browserAttemptContext,
  discardBrowserSession,
  ownedSignInEnabled,
  storeBoundSession,
  storeSession,
} from "./session";
import { SESSION_COOKIE_NAME } from "./session-cookie";
import type { SessionBinding } from "./sign-in-attempt";
import { type TestSessionSpec, toDevelopmentSessionRecord } from "./test-session-record";

/**
 * テスト用の session を発行する。
 *
 * @remarks
 * 実在の IdP を通さずに「ログイン済み」へ到達させる口です。**本番で開いてはならない**ため、
 * 開ける環境の判定は呼び出し側（Server Action と Route Handler）が持ちます。ここが持つのは、組み立てたものを
 * cookie へ載せることだけです。
 *
 * 認可の往復を通す経路（`AUTH_MODE=dev`）はここを通りません。あちらは `/api/auth/callback` が
 * session を置くため、組み立てだけを {@link toTestSessionRecord} から借ります。
 *
 * @param spec - 発行するテスト用 session の指定
 * @param binding - 世代管理を使う場合に発行開始前に確保した試行
 */
export async function issueTestSession(
  spec: TestSessionSpec,
  binding?: SessionBinding,
): Promise<void> {
  const record = toDevelopmentSessionRecord(spec);
  if (binding !== undefined) {
    if (
      record.source === "owned" ||
      !(await storeBoundSession({ ...record, source: "development" }, binding, "running"))
    ) {
      throw new Error("開発用の認証試行が失効しました");
    }
  } else {
    await storeSession(record);
  }
}

/**
 * テスト用に発行した session を捨てる。
 *
 * @remarks
 * cookie を消すだけで、IdP へは向かいません。この session は IdP を通さずに作ったもので、
 * 終わらせる相手が居ないためです（通常のログアウトは、`signOut()` が返す先へ利用者を送って
 * IdP 側も終わらせます）。
 */
export async function discardTestSession(): Promise<void> {
  if (ownedSignInEnabled()) {
    const context = await browserAttemptContext();
    await discardBrowserSession(context?.generation);
    return;
  }
  (await cookies()).delete(SESSION_COOKIE_NAME);
}
