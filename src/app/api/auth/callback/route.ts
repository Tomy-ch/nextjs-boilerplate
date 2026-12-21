import { mergeGuestCart } from "@/adapters/server/api/cart"; // sample:line
import { fetchSessionRole } from "@/adapters/server/api/user-roles"; // sample:line
import { fetchPendingRegistrationStatus } from "@/adapters/server/api/users"; // sample:line
import { getSessionResolver } from "@/adapters/server/auth/resolver";
import {
  activateRegistrationSession, // sample:line
  browserAttemptContext,
  clearSession,
  discardBrowserSession,
  getAuthRedirectOrigin, // sample:line
  ownedSignInEnabled,
  storeBoundSession,
  storeSession,
  takeTransaction,
  verifyRegistrationSession, // sample:line
} from "@/adapters/server/auth/session";
import { readSignInForm } from "@/adapters/server/http/form-request"; // sample:line
import { isUnauthenticated } from "@/errors/app-error"; // sample:line
import { getLogger, reportQuietly } from "@/logging/logging.server";
import { toSafeReturnUrl } from "@/model/return-url";

/** 認証をやり直させる先。 */
const LOGIN_PATH = "/login";

// sample:begin
/**
 * 未認証のまま貯めた状態を、確立した session の主体へ引き継ぐ。
 *
 * @remarks
 * **失敗させません。** ログインの成否は認証の成否で決まり、それに付随する処理の結果を
 * 従属させません。利用者から見えるのはログインの成功だけで、引き継げなかったことは記録から
 * 辿ります。
 *
 * 起こすのはここだけです。未認証時の識別子と確立直後の session が同時に手元にあるのはこの 1 箇所で、
 * 複数の起点を持つと同じ状態遷移に二重適用と競合の面が増えます。
 */
async function takeOverGuestState(attempt?: string): Promise<void> {
  try {
    const result = attempt === undefined ? await mergeGuestCart() : await mergeGuestCart(attempt);

    if (
      result !== null &&
      (result.clampedProductIds.length > 0 || result.droppedProductIds.length > 0)
    ) {
      reportQuietly(() =>
        getLogger().info("ゲストのカートの一部を引き継げませんでした", {
          clamped: result.clampedProductIds.length,
          dropped: result.droppedProductIds.length,
        }),
      );
    }
  } catch (cause) {
    reportQuietly(() =>
      getLogger().warn("ゲストのカートを引き継げませんでした", { cause: String(cause) }),
    );
  }
}
// sample:end

/**
 * 認可コードを受け取り、session の状態に応じて次の画面へ送る。
 *
 * @remarks
 * 失敗はすべてログイン画面へ戻します。ここで理由を画面へ持ち出さないのは、`state` 不一致や
 * 復号失敗のような検証結果が、攻撃者に「何が通って何が弾かれたか」を教える材料になるためです。
 * 利用者にとってはどの失敗も「やり直す」しかありません。
 *
 * ロール解決前の session は登録の確認へ送ります。次のリクエストは cookie から資格情報を読めるので、
 * そこで登録済みとロールを確かめてから通常の session を発行します。
 */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const code = params.get("code");
  const state = params.get("state");
  const transaction = ownedSignInEnabled()
    ? await takeTransaction(state ?? undefined)
    : await takeTransaction();

  if (code === null || state === null || transaction === null || state !== transaction.state) {
    // 何が欠けたのかは記録に残す。認可要求から戻るまでに時間が空いて一時状態が切れた場合と、
    // IdP がエラーを返した場合とで、運用側の打ち手が違う。
    reportQuietly(() =>
      getLogger().warn("認可の応答を受け取れませんでした", {
        hasCode: code !== null,
        hasState: state !== null,
        hasTransaction: transaction !== null,
      }),
    );

    return Response.redirect(new URL(LOGIN_PATH, request.url), 302);
  }

  try {
    if (transaction.binding === undefined) await clearSession();
    const record = await getSessionResolver().completeAuthorization({ code, state, transaction });

    if (transaction.binding === undefined) {
      await storeSession(record);
    } else if (!(await storeBoundSession(record, transaction.binding, "running"))) {
      return Response.redirect(new URL(LOGIN_PATH, request.url), 302);
    }
    // sample:begin
    if (record.session.role === null) {
      return Response.redirect(new URL("/onboarding", request.url), 302);
    }
    // sample:end
    await takeOverGuestState(); // sample:line

    // 認可要求時に検証した復帰先も、cookie から読み戻した後に再検証する。
    return Response.redirect(new URL(toSafeReturnUrl(transaction.returnUrl), request.url), 302);
  } catch (cause) {
    // 画面へは理由を出さないが、記録には残す。残さないと、IdP 側の設定違いで全員が入れない
    // 状態になっても、手掛かりが「ログイン画面へ戻る」だけになる。
    reportQuietly(() => getLogger().warn("認可の完了に失敗しました", { cause: String(cause) }));

    return Response.redirect(new URL(LOGIN_PATH, request.url), 302);
  }
}

// sample:begin
/**
 * 登録済みと業務ロールを確認し、登録用 session を通常の session に切り替える。
 *
 * @remarks
 * フォームを開いた後にログインをやり直せるため、送信の試みと現在の cookie を照合してから本人の API を呼ぶ。
 */
export async function POST(request: Request): Promise<Response> {
  const url = getAuthRedirectOrigin();
  if (request.headers.get("origin") !== url) {
    return new Response(null, { status: 403 });
  }

  const form = await readSignInForm(request);
  if (typeof form === "number") return new Response(null, { status: form });
  if (form.size !== 1) return new Response(null, { status: 400 });
  const attempt = form.get("attempt");
  const generation = (await browserAttemptContext())?.generation;
  const pending = await verifyRegistrationSession();
  if (typeof attempt !== "string" || pending === null || attempt !== pending.attempt) {
    return Response.redirect(new URL(LOGIN_PATH, url), 303);
  }

  try {
    if ((await fetchPendingRegistrationStatus()) !== "registered") {
      return Response.redirect(new URL("/onboarding", url), 303);
    }
    const destination = await activateRegistrationSession(attempt, await fetchSessionRole());
    if (destination === null) {
      return Response.redirect(new URL(LOGIN_PATH, url), 303);
    }
    await takeOverGuestState(attempt);
    return Response.redirect(new URL(toSafeReturnUrl(destination), url), 303);
  } catch (cause) {
    reportQuietly(() => getLogger().warn("ロールを確定できませんでした", { cause: String(cause) }));
    if (isUnauthenticated(cause)) {
      if (generation === undefined) await clearSession();
      else await discardBrowserSession(generation);
      const login = new URL(LOGIN_PATH, url);
      login.searchParams.set("returnUrl", toSafeReturnUrl(pending.returnUrl));
      return Response.redirect(login, 303);
    }
    return Response.redirect(new URL("/onboarding?retry=1", url), 303);
  }
}
// sample:end
