import "server-only";

import { getAuthConfig } from "@/config/auth/auth.server";
import type { SessionIdentity } from "@/model/session";

import { getSessionResolver } from "./resolver";

/**
 * cookie の値だけから身元を読む。入口の楽観判定に使う。
 *
 * @remarks
 * `proxy.ts` は matcher に該当するリクエストの前捌きで動きます。ここでは session cookie から読める
 * 情報だけを使い、データ源を引く判定は置きません。
 *
 * 受け取るのが `Request` ではなく cookie の値そのものなのは、取り出し方（`NextRequest` か
 * ヘッダの解析か）に依存させないためです。
 *
 * **これは確定認可ではありません。** 返した身元が正しいことは、データ源に最も近い所で
 * 改めて確かめます。
 *
 * @param sealed - session cookie の値。無ければ undefined
 * @returns 復元できなければ null
 */
export async function readOptimisticSession(
  sealed: string | undefined,
): Promise<SessionIdentity | null> {
  if (sealed === undefined) {
    return null;
  }

  const record = await getSessionResolver().restore(sealed);
  if (record === null) return null;
  const enabled = getAuthConfig().localSignIn != null;
  return enabled === (record.binding !== undefined) ? record.session : null;
}
