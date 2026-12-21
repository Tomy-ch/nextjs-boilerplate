import { z } from "zod";
import { isDevelopmentAccessAllowed } from "@/adapters/server/auth/development-access";
import { beginDevelopmentSession, ownedSignInEnabled } from "@/adapters/server/auth/session";
import { issueTestSession } from "@/adapters/server/auth/test-session";
import { SESSION_ROLE } from "@/model/session";

/** 発行する session の指定。 */
const IssueRequest = z.object({
  /** 誰として振る舞うか。 */
  subject: z.string().min(1).default("user-john-doe"),
  role: z.enum([SESSION_ROLE.admin, SESSION_ROLE.user]).default(SESSION_ROLE.user),
  /** 失効までの秒数。失効の挙動を試すために短くもできる。 */
  expiresInSeconds: z.number().int().positive().default(3600),
  registration: z.enum(["eligible", "unavailable"]).optional(),
});

/**
 * テスト用に session を直接発行する。
 *
 * @remarks
 * E2E はこの入口で、IdP に接続せずにログイン済みの状態を作ります。発行する Access Token はテスト用です。
 * 実トークンを使うローカル検証では、通常のログイン経路（`/api/auth/login`）を使います。
 *
 * 制御できる幅は広く取ってあります。役割も失効までの秒数も指定できるのは、テストが到達したい
 * 状態を実システムの都合で狭めないためです。危険は口を開ける環境で閉じます。
 *
 * session の組み立ては `adapters/server` が持ちます。ここが持つのは、開ける環境の判定と
 * 受け取った指定の検証だけです。
 *
 * @returns 発行できたときは 204。指定が不正なときは 400。開けていない環境では 404
 */
export async function POST(request: Request): Promise<Response> {
  if (!(await isDevelopmentAccessAllowed())) {
    // 403 にしない。存在を知らせないほうが、設定を誤ったまま公開したときの被害が小さい。
    return new Response(null, { status: 404 });
  }

  const parsed = IssueRequest.safeParse(await request.json().catch(() => ({})));

  if (!parsed.success) {
    return Response.json({ message: "session の指定が不正です" }, { status: 400 });
  }

  if (ownedSignInEnabled()) await issueTestSession(parsed.data, await beginDevelopmentSession());
  else await issueTestSession(parsed.data);

  return new Response(null, { status: 204 });
}
