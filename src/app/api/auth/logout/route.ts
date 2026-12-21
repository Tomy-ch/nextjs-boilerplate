import { clearCartSession } from "@/adapters/server/api/cart-session"; // sample:line
import { signOut } from "@/adapters/server/auth/session";

/** ログアウト後に見せる画面。 */
const HOME_PATH = "/";

/**
 * session を破棄し、続けて利用者を IdP のログアウトへ送り出す。
 *
 * @remarks
 * セッションの破棄は状態を変更するので、POST を受け付けます。
 *
 * **IdP 側を終わらせるのはこの応答ではなく、次の遷移です**（{@link signOut}）。利用者を送り出す
 * ところまでがここの仕事で、戻り先は IdP が引き受けます。
 *
 * トップへ戻すのは、IdP 側の送り先が得られなかった場合です。通常、`signOut` は先にアプリの
 * セッション Cookie を破棄してから、IdP 側の送り先を求めます。
 */
export async function POST(request: Request): Promise<Response> {
  await clearCartSession(); // sample:line

  const destination = await resolveDestination();

  return Response.redirect(destination ?? new URL(HOME_PATH, request.url).toString(), 303);
}

/**
 * ログアウト後に送り出す先を決める。
 *
 * @returns IdP のログアウト。終わらせる口が無いとき、または引けなかったとき null
 */
async function resolveDestination(): Promise<string | null> {
  try {
    return await signOut();
  } catch {
    // 送り先の取得に失敗したら、呼び出し元がトップへの遷移を返す。
    return null;
  }
}
