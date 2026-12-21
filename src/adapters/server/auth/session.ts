import "server-only";

import { cookies } from "next/headers";
import { cache } from "react";

import { getAuthConfig } from "@/config/auth/auth.server";
import type { PendingSession, Session } from "@/model/session";

import { taintObjectReference } from "../taint/taint";
import { createRandomToken } from "./random-token";
import { getSessionResolver } from "./resolver";
import {
  BROWSER_ATTEMPT_COOKIE_NAME,
  baseCookieOptions,
  REGISTRATION_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  TRANSACTION_COOKIE_NAME,
  TRANSACTION_MAX_AGE_SECONDS,
} from "./session-cookie";
import type { AuthorizationRecord, AuthorizationTransaction } from "./session-resolver";
import {
  advanceSessionBinding,
  beginBrowserAttempt, // sample:line
  createBrowserAttempt,
  currentSessionBinding, // sample:line
  readBrowserAttempt,
  resetBrowserAttempt, // sample:line
  type SessionBinding,
} from "./sign-in-attempt";

/**
 * cookie から session とトークンを復元する。
 *
 * @remarks
 * `adapters/server` の外へ出しません。返り値には Access Token が含まれるため、内側の層が
 * これを呼べると「うっかり client へ渡す」経路が生まれます。内側が使うのは
 * {@link verifySession} です。
 *
 * 復号を 1 リクエストにつき 1 度へ畳むために memo 化します。認可の検査はデータ源の近くで
 * 何度も行われる想定であり、その都度復号すると回数がそのまま費用になります。
 *
 * **復元した記録を汚します。** 出しては困るのは Access Token と ID Token で、それを含む
 * 記録をそのまま Client Component へ渡すと、渡した時点で描画が落ちます。ここで汚すのは、
 * 記録が生まれる場所がここだけだからです（[README](./README.md#registering-what-must-not-reach-the-client)）。
 *
 * @returns 復元した session の記録。cookie が無い、または復元できなければ null
 */
async function restoreSessionRecord(): Promise<AuthorizationRecord | null> {
  const sealed = (await cookies()).get(SESSION_COOKIE_NAME)?.value;

  if (sealed === undefined) {
    return null;
  }

  const record = await getSessionResolver().restore(sealed);

  if (record !== null) {
    taintObjectReference(
      "session の記録には資格情報が含まれます。Client Component へ渡すのは verifySession() が返す身元だけにしてください",
      record,
    );
  }

  return record;
}

const readSessionRecord = cache(restoreSessionRecord);
// 昇格前の照会と昇格後のカート引継ぎが同じリクエストで走る。通常側には昇格後の cookie を読ませる。 // sample:line
const readRegistrationSessionRecord = cache(restoreSessionRecord);

/**
 * 確定認可の入口。session を検証して身元を返す。
 *
 * @remarks
 * データ取得・Server Action・Route Handler は、進む前に必ずここを通します。`proxy.ts` の楽観判定は
 * 入口の前捌きに過ぎず、防御線はこちら側です。
 *
 * 返すのは身元だけで、トークンは含めません。
 *
 * @returns 未認証・失効・復号できないときは null
 */
export const verifySession = cache(async (): Promise<Session | null> => {
  const session = (await currentRecord(await readSessionRecord()))?.session;
  return session === undefined || session.role === null ? null : session;
});

/**
 * 登録用の資格情報が有効な主体にだけ、登録用の身元を返す。
 * @returns 有効な登録用セッション。通常の利用者や失効済みは null
 */
export async function verifyRegistrationSession(): Promise<PendingSession | null> {
  const session = (await currentRecord(await readRegistrationSessionRecord()))?.session;
  return session?.role === null ? session : null;
}

/**
 * 認証済みの API 呼び出しに付ける Bearer を返す。
 *
 * @remarks
 * 呼び出し側が個別に Authorization ヘッダを組み立てないよう、取り出し口をここに 1 つだけ置きます。
 *
 * @returns 未認証なら null
 */
export async function getAccessToken(): Promise<string | null> {
  const record = await currentRecord(await readSessionRecord());
  return record?.session.role == null ? null : record.accessToken;
}

/**
 * 登録照会・登録・ロール確認用の通信にだけ渡す資格情報を取得する。
 * @returns 現在の登録用 Bearer
 */
export async function getRegistrationAccessToken(): Promise<string | null> {
  const record = await currentRecord(await readRegistrationSessionRecord());
  return record?.session.role === null ? record.accessToken : null;
}

/**
 * 検証済みのロールで現在の登録用セッションを通常のセッションに切り替える。
 * @param attempt - 登録用フォームに結び付けた試行
 * @param role - GBP で確認した通常ロール
 * @returns 実際に切り替えられたときの復帰先
 */
export async function activateRegistrationSession(attempt: string, role: Session["role"]) {
  const record = await currentRecord(await readRegistrationSessionRecord());
  if (record?.session.role !== null || record.session.attempt !== attempt) {
    return null;
  }
  const { userId, expiresAt, returnUrl } = record.session;
  const promoted = { ...record, session: { userId, expiresAt, role } };
  // sample:begin
  if (record.binding !== undefined) {
    return (await storeBoundSession(promoted, record.binding, "pending")) ? returnUrl : null;
  }
  // sample:end
  const sealed = await getSessionResolver().seal(promoted);
  const store = await cookies();
  if (store.get(REGISTRATION_COOKIE_NAME)?.value !== record.registrationReference) return null;
  store.set(SESSION_COOKIE_NAME, sealed, {
    ...baseCookieOptions(),
    maxAge: sessionMaxAge(expiresAt),
  });
  return returnUrl;
}

/**
 * session を cookie へ載せる。
 *
 * @remarks
 * cookie の寿命は session の失効時刻に合わせます。長く持たせても、中の Access Token が
 * 期限切れになった時点で API が通らなくなるだけです。
 *
 * @param record - cookie へ載せる session の記録
 */
export async function storeSession(record: AuthorizationRecord): Promise<void> {
  if (
    ownedSignInEnabled() || // sample:line
    record.binding !== undefined ||
    record.source === "owned" ||
    record.registrationReference !== undefined
  ) {
    throw new Error("ブラウザの認証試行を確定できませんでした");
  }
  const reference = record.session.role === null ? createRandomToken() : undefined;
  const sealed = await getSessionResolver().seal(
    reference === undefined ? record : { ...record, registrationReference: reference },
  );
  const store = await cookies();
  const options = { ...baseCookieOptions(), maxAge: sessionMaxAge(record.session.expiresAt) };
  if (reference !== undefined) store.set(REGISTRATION_COOKIE_NAME, reference, options);
  else if (store.get(REGISTRATION_COOKIE_NAME) !== undefined)
    store.delete(REGISTRATION_COOKIE_NAME);
  store.set(SESSION_COOKIE_NAME, sealed, options);
}

/**
 * セッションと Cookie の有効期限を揃える。
 * @param expiresAt - セッションの失効時刻
 * @returns Cookie の残存秒数。失効済みの場合は 0
 */
function sessionMaxAge(expiresAt: Date): number {
  return Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
}

/** セッションと登録継続用のブラウザ参照を破棄する。 */
export async function clearSession(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE_NAME);
  store.delete(REGISTRATION_COOKIE_NAME);
}

/**
 * ログアウトする。自分の cookie を破棄し、IdP 側を終わらせるための送り先を返す。
 *
 * @remarks
 * IdP の送り先を組み立てる前に cookie を削除します。送り先を取得できない場合も、ローカルでは
 * 先にログアウトを済ませるためです。
 *
 * **IdP 側の終了はここでは済んでいません。** 終わらせるのは、返した先へ利用者のブラウザが
 * 実際に着いたときです（`SessionResolver.endSession`）。返り値を捨てると手元だけのログアウトに
 * なり、直後の再ログインが認証を求めずに素通りします。
 *
 * 送り先を組み立てられなかったときは投げます。呼び出し側は「自分の session は既に消えている」
 * ことを前提に、利用者へ何を見せるかを決められます。ここで握り潰すと、IdP に session が残った
 * ことを誰も知れなくなります。
 *
 * @param expectedGeneration - 破棄対象として先に捕捉した試行世代
 * @returns 利用者のブラウザを送り出す先。未認証だったとき、または IdP が口を持たないとき null
 * @throws IdP を引けず送り先を組み立てられなかったとき
 */
export async function signOut(expectedGeneration?: string): Promise<string | null> {
  const expected = expectedGeneration ?? (await browserAttemptContext())?.generation; // sample:line
  const record = await currentRecord(await readSessionRecord());

  // sample:replace-begin
  if (!(await discardBrowserSession(expected))) return null;
  // sample:replace-with
  // = await discardBrowserSession(expectedGeneration);
  // sample:replace-end

  if (record === null) {
    return null;
  }

  return getSessionResolver().endSession(record);
}

/**
 * 認可要求の一時状態を cookie へ載せる。
 *
 * @remarks
 * 中身は Resolver が封緘したまま扱います。ここが形を知っていると、認証方式を差し替えるたびに
 * cookie を扱う側も書き直すことになります。
 *
 * @param transaction - cookie へ載せる認可要求の一時状態
 */
export async function storeTransaction(transaction: AuthorizationTransaction): Promise<void> {
  const sealed = await getSessionResolver().sealTransaction(transaction);

  (await cookies()).set(TRANSACTION_COOKIE_NAME, sealed, {
    ...baseCookieOptions(),
    maxAge: TRANSACTION_MAX_AGE_SECONDS,
  });
}

// sample:replace-begin
/**
 * 認可要求の一時状態を取り出し、同時に破棄する。
 *
 * @remarks
 * 取り出しと破棄を分けません。一時状態は 1 回の往復でだけ有効であり、残しておくと同じ
 * `state` と検証子で 2 度目の交換を試せます。
 *
 * @param state - 所有ログインを併用する場合に照合する認可応答の state
 * @returns 無い、または解釈できなければ null
 */
export async function takeTransaction(state?: string): Promise<AuthorizationTransaction | null> {
  // sample:replace-with
  // = /**
  // =  * 認可要求の一時状態を取り出し、同時に破棄する。
  // =  * @param _state - この構成では使わない認可応答の state
  // =  * @returns 無い、または解釈できなければ null
  // =  */
  // = export async function takeTransaction(_state?: string): Promise<AuthorizationTransaction | null> {
  // sample:replace-end
  const store = await cookies();
  const sealed = store.get(TRANSACTION_COOKIE_NAME)?.value;

  // sample:replace-begin
  if (!ownedSignInEnabled()) store.delete(TRANSACTION_COOKIE_NAME);
  // sample:replace-with
  // = store.delete(TRANSACTION_COOKIE_NAME);
  // sample:replace-end
  if (sealed === undefined) return null;

  const transaction = await getSessionResolver().restoreTransaction(sealed);
  // sample:replace-begin
  if (!ownedSignInEnabled()) return transaction?.binding === undefined ? transaction : null;
  const binding = transaction?.binding;
  if (
    transaction === null ||
    binding === undefined ||
    transaction.state !== state ||
    binding.browser !== store.get(BROWSER_ATTEMPT_COOKIE_NAME)?.value ||
    !advanceSessionBinding(binding, "federation", "running")
  )
    return null;
  store.delete(TRANSACTION_COOKIE_NAME);
  return transaction;
  // sample:replace-with
  // = return transaction?.binding === undefined ? transaction : null;
  // sample:replace-end
}
/**
 * ローカルに所有ログインの接続設定が揃っているか調べる。
 * @returns 所有経路と世代管理を有効にできる場合は true
 */
export function ownedSignInEnabled(): boolean {
  // sample:replace-begin
  return getAuthConfig().localSignIn != null;
  // sample:replace-with
  // = return false;
  // sample:replace-end
}
/**
 * ブラウザに公開する認証のオリジンを取得する。
 * @returns 設定済みの認証コールバックのオリジン
 */
export function getAuthRedirectOrigin(): string {
  return new URL(getAuthConfig().redirectUri).origin;
}

/**
 * 設定した認証の公開 origin と現在の要求を比較する。
 * @param request - 認証経路に入る要求
 * @param requireOrigin - 書き込みの送信元も照合するか
 * @returns 同一サイトの要求として扱える場合は true
 */
export function matchesLocalAuthOrigin(request: Request, requireOrigin = false): boolean {
  const origin = getAuthRedirectOrigin();
  return (
    new URL(request.url).origin === origin &&
    (!requireOrigin || request.headers.get("origin") === origin)
  );
}
/**
 * 認証試行へひも付く参照を Cookie から読む。
 * @returns ブラウザ参照。Cookie がなければ undefined
 */
export async function readBrowserCookie(): Promise<string | undefined> {
  return (await cookies()).get(BROWSER_ATTEMPT_COOKIE_NAME)?.value;
}
/**
 * 画面と公開操作が使える現在の試行情報を取得する。
 * @returns 有効な試行情報。継続値は含めない
 */
export async function browserAttemptContext(): Promise<ReturnType<typeof readBrowserAttempt>> {
  // sample:replace-begin
  return ownedSignInEnabled() ? readBrowserAttempt(await readBrowserCookie()) : null;
  // sample:replace-with
  // = return null;
  // sample:replace-end
}
/**
 * ブラウザに有効な試行参照がなければ発行する。
 * @returns 有効な参照。新規発行できない場合は null
 */
export async function prepareBrowserAttempt(): Promise<string | null> {
  const store = await cookies();
  const existing = store.get(BROWSER_ATTEMPT_COOKIE_NAME)?.value;
  if (existing !== undefined && readBrowserAttempt(existing) !== null) return existing;
  const browser = createBrowserAttempt();
  if (browser !== null) {
    store.set(BROWSER_ATTEMPT_COOKIE_NAME, browser, baseCookieOptions());
    store.delete(SESSION_COOKIE_NAME);
  }
  return browser;
}
/**
 * 開発用セッション発行より先に、発行できる試行を捕捉する。
 * @returns ローカル世代管理時の試行。従来モードでは undefined
 */
export async function beginDevelopmentSession(): Promise<SessionBinding | undefined> {
  // sample:replace-begin
  if (!ownedSignInEnabled()) return undefined;
  const browser = await prepareBrowserAttempt();
  const attempt = browser === null ? null : readBrowserAttempt(browser);
  if (browser === null || attempt === null)
    throw new Error("開発用の認証試行を開始できませんでした");
  if (!resetBrowserAttempt(browser, attempt.generation)) {
    throw new Error("開発用の認証試行を更新できませんでした");
  }
  const binding = beginBrowserAttempt(browser, "running");
  if (binding === null) throw new Error("開発用の認証試行を開始できませんでした");
  return binding;
  // sample:replace-with
  // = return undefined;
  // sample:replace-end
}
/**
 * 復元済みのセッションが現在も認可に使えるか確かめる。
 * @param record - Cookie から復元した記録
 * @returns モードと世代・段階が一致する記録
 */
async function currentRecord(
  record: AuthorizationRecord | null,
): Promise<AuthorizationRecord | null> {
  if (record === null) return null;
  const binding = record.binding;
  // sample:begin
  if (ownedSignInEnabled()) {
    const stage = record.session.role === null ? "pending" : "active";
    return binding !== undefined &&
      binding.browser === (await readBrowserCookie()) &&
      currentSessionBinding(binding, stage)
      ? record
      : null;
  }
  // sample:end
  if (binding !== undefined || record.source === "owned") return null;
  const reference = record.registrationReference;
  if (reference === undefined) return record.session.role === null ? null : record;
  return reference === (await cookies()).get(REGISTRATION_COOKIE_NAME)?.value ? record : null;
}
/**
 * 現在の試行を確定し、対応するセッション Cookie を発行する。
 * @param record - 発行する記録
 * @param binding - 現在でなければならない試行
 * @param from - 遷移前に期待する段階
 * @returns 世代照合と段階の切り替えが成功した場合は true
 */
export async function storeBoundSession(
  record: AuthorizationRecord,
  binding: SessionBinding,
  from: "running" | "pending",
): Promise<boolean> {
  const expiresAt = record.session.expiresAt.getTime();
  const sealed = await getSessionResolver().seal({ ...record, binding });
  const store = await cookies();
  if (
    binding.browser !== store.get(BROWSER_ATTEMPT_COOKIE_NAME)?.value ||
    !advanceSessionBinding(
      binding,
      from,
      record.session.role === null ? "pending" : "active",
      expiresAt,
    )
  ) {
    return false;
  }
  const maxAge = sessionMaxAge(record.session.expiresAt);
  store.set(SESSION_COOKIE_NAME, sealed, { ...baseCookieOptions(), maxAge });
  return true;
}
// sample:replace-begin
/**
 * 指定された世代の認証試行と Cookie を破棄する。
 * @param expectedGeneration - 遅延した処理から破棄を許す世代
 * @returns 現在の認証状態を破棄できた場合は true
 */
export async function discardBrowserSession(expectedGeneration?: string) {
  // sample:replace-with
  // = /**
  // =  * セッションと登録継続用の Cookie を破棄する。
  // =  * @param _expectedGeneration - この構成では使わない試行世代
  // =  * @returns Cookie の破棄を完了したら true
  // =  */
  // = export async function discardBrowserSession(_expectedGeneration?: string) {
  // sample:replace-end
  const store = await cookies();
  // sample:begin
  const browser = store.get(BROWSER_ATTEMPT_COOKIE_NAME)?.value;
  if (
    ownedSignInEnabled() &&
    browser !== undefined &&
    expectedGeneration !== undefined &&
    !resetBrowserAttempt(browser, expectedGeneration)
  )
    return false;
  // sample:end
  store.delete(SESSION_COOKIE_NAME);
  store.delete(REGISTRATION_COOKIE_NAME);
  if (ownedSignInEnabled()) store.delete(TRANSACTION_COOKIE_NAME); // sample:line
  return true;
}
