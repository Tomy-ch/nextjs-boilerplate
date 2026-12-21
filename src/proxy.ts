import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { readOptimisticSession } from "@/adapters/server/auth/optimistic-session";
import {
  BROWSER_ATTEMPT_COOKIE_NAME, // sample:line
  SESSION_COOKIE_NAME,
} from "@/adapters/server/auth/session-cookie";
import { getAuthConfig } from "@/config/auth/auth.server"; // sample:line
import { getHttpConfig } from "@/config/http/http.server";
import { getMaintenanceConfig } from "@/config/maintenance/maintenance.server";
import { allowedRolesFor } from "@/model/authz";
import {
  allowsCategory,
  CONSENT_CATEGORY,
  CONSENT_COOKIE_NAME,
  CONSENT_MAX_AGE_SECONDS,
  MEASUREMENT_ID_COOKIE_NAME,
  parseConsentState,
} from "@/model/consent";
import {
  corsHeadersFor,
  isStateChanging,
  judgeOrigin,
  preflightHeadersFor,
} from "@/model/cross-origin";
import { toSafeReturnUrl } from "@/model/return-url";
import { hasAllowedRole } from "@/model/session";

/** 認証をやり直させる先。 */
const LOGIN_PATH = "/login";

/** 停止中に見せる画面。 */
const MAINTENANCE_PATH = "/maintenance";

/**
 * 停止中も通す経路。
 *
 * @remarks
 * 停止中の画面自身が資材を取りに行けなくなるため、静的アセットを止めません。ただしそれは
 * {@link config} の選別が既に外しているので、ここに並ぶのは選別を通ってくる経路だけです。
 *
 * 生存確認は外形監視のため止めません（理由は `src/app/api/health/route.ts`）。
 *
 * 停止画面自身を含めます。差し替え先を差し替えの対象にすると、rewrite が自分を指します。
 */
const OPEN_PATHS: ReadonlySet<string> = new Set([MAINTENANCE_PATH, "/api/health"]);

/**
 * 止めているあいだも描いてよい method。
 *
 * @remarks
 * **差し替えは描く先を変えるだけで、要求そのものは後段へ流れます。** 読み取り以外をここで断るのは、
 * 差し替えた要求での Server Action の扱いを framework が約束していないためです。**扱いに依存すると、
 * それが変わった日に黙って開きます。**（`docs/spec/route/maintenance/page.function.md`）
 */
const OPEN_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD"]);

/**
 * 止めているあいだ、断る要求へ返す状態。
 *
 * @remarks
 * ここは差し替えではなく proxy が自分で返す応答なので、状態がそのまま配信されます
 * （rewrite に載せた status は読まれません。`docs/spec/route/maintenance/page.function.md`）。
 */
const STOPPED_STATUS = 503;

/** 別 origin への CORS を開く経路の接頭辞。開くのは BFF だけ。 */
const BFF_PREFIX = "/api/";

/**
 * 資格情報を載せた要求への応答に付ける `Cache-Control`。画面や handler ごとには書かない
 * （{@link finalize}）。
 */
const PRIVATE_CACHE_CONTROL = "private, no-store";

/**
 * 役割が足りないときに送る先。
 *
 * @remarks
 * ログインへは送りません（{@link proxy}）。403 の面を出さない理由は
 * `docs/rules.md#authorization`。
 */
const FALLBACK_PATH = "/";

/**
 * 入口の前捌き。配信を止めているあいだは読み取りを停止画面へ差し替えてそれ以外を断り、そうで
 * なければ到達してよい役割を持たないリクエストを捌く。
 *
 * @remarks
 * **停止の判定を先に置きます。** 止めているあいだに認可を先に見ると、未認証の要求だけがログイン
 * へ送られ、止まっていることが経路によって見えたり見えなかったりします。止めるのは全ルートに
 * 対する一つの判断なので、経路ごとの判定より前に済ませます。
 *
 * **読み取りの応答は 200 です**（{@link STOPPED_STATUS}）。画面へ 503 を返したい配備では、配信面
 * （CDN / ロードバランサ）が前に立ちます。
 *
 * 認可について、**ここは防御線ではありません。** cookie を読むだけの前捌きであり、確定認可はデータ源に最も
 * 近い所（`adapters/server` の `verifySession()`）が持ちます（`docs/rules.md#authorization`）。
 * ここを唯一の検査にすると、Proxy を通らない経路がそのまま穴になります。
 *
 * prefetch を含む全リクエストで走るため、データ源を参照しません。cookie の復号だけに留めるのは
 * 費用の問題であると同時に、Proxy が CDN へ配置され得るという配置上の制約でもあります。
 *
 * **どの経路に何の役割が要るかは持ちません。** 宣言は `model/authz` にあり、確定認可の側も同じ
 * 宣言を引きます。ここに書き写すと、前捌きと確定認可が別々の条件で判定するようになります。
 *
 * 未認証と役割不足を分けます。前者はやり直せるのでログインへ戻し、後者はやり直しても同じ結果に
 * なるため戻しません。
 *
 * 認可とは別に、要求の内容に依るヘッダをここで扱います —— 資格情報を載せた要求への
 * `Cache-Control`（{@link PRIVATE_CACHE_CONTROL}）と、宣言で許した別 origin への CORS ヘッダ
 * （`HTTP_ALLOWED_ORIGINS`）です。要求に依らないヘッダは `next.config.ts` が持ちます。
 * origin の判定は `model/cross-origin` が持ち、ここは判定の結果を応答へ写すだけです。
 *
 * 同意に紐づく計測 id の発行と撤去も同じ理由でここが持ちます（{@link syncMeasurementId}）。
 * 画面のどれか一つに置くと、その画面を通らない訪問で発行されません。
 */
export async function proxy(request: NextRequest): Promise<Response> {
  const url = new URL(request.url);

  if (getMaintenanceConfig().isStopped && !OPEN_PATHS.has(url.pathname)) {
    return finalize(
      request,
      OPEN_METHODS.has(request.method)
        ? NextResponse.rewrite(new URL(MAINTENANCE_PATH, url))
        : new NextResponse(null, { status: STOPPED_STATUS }),
      url,
    );
  }

  const verdict = judgeOrigin(
    {
      origin: request.headers.get("origin"),
      host: request.headers.get("x-forwarded-host") ?? request.headers.get("host"),
    },
    getHttpConfig().allowedOrigins,
  );

  // 許していない origin からの書き込みは、handler へ届く前に止める
  // （`docs/rules.md#authorization`）。
  // 読むだけの要求は止めない —— CORS ヘッダを付けないので、ブラウザ側で応答を読めない。
  if (verdict.kind === "untrusted" && isStateChanging(request.method)) {
    return new NextResponse(null, { status: 403 });
  }

  // sample:begin
  if (
    url.pathname === "/login" &&
    request.method === "GET" &&
    !request.cookies.has(BROWSER_ATTEMPT_COOKIE_NAME) &&
    getAuthConfig().localSignIn != null
  ) {
    const prepare = new URL("/api/auth/login", url);
    prepare.searchParams.set("prepare", "1");
    const destination = url.searchParams.get("returnUrl");
    if (destination !== null) prepare.searchParams.set("returnUrl", toSafeReturnUrl(destination));
    return finalize(request, NextResponse.redirect(prepare), url);
  }
  // sample:end

  const response =
    verdict.kind === "allowed" && url.pathname.startsWith(BFF_PREFIX)
      ? await openCors(request, verdict.origin)
      : await authorize(request);

  return finalize(request, response, url);
}

/**
 * 応答を返す前の始末。同意と計測 id を突き合わせ、共有してよいかを決める。
 *
 * @remarks
 * **止めているあいだの応答も通します。** 通さないと、停止中に同意を外した利用者の計測 id が、
 * 停止が明けるまで消えません —— 差し替えは URL を動かさないので、開いたままの経路への要求は
 * 止まっているあいだ何度でもあの分岐へ落ちます。
 *
 * **通らない出口が一つあります。** 宣言に無い origin からの書き込みを断る 403 は、cookie を
 * 書き換えず本文も持たないため、ここへ回さず直接返します。
 *
 * **cookie を書き換えた応答は共有キャッシュへ載せません。** 資格情報を載せた要求への応答だけを
 * 外すと、**匿名で同意済みの訪問者へ計測 id を配る応答**が漏れます。固めて配れる画面は
 * `s-maxage` を伴うため、その応答を保存した CDN は以後の訪問者全員へ同じ id を配ります
 * （`docs/rules.md#data-classification`）。
 *
 * @param request - 受信した要求
 * @param response - 差し替え後の応答
 * @param url - 要求の URL
 * @returns 送出する応答
 */
function finalize(request: NextRequest, response: NextResponse, url: URL): NextResponse {
  syncMeasurementId(request, response, url);

  if (
    url.pathname === "/login" ||
    url.pathname.startsWith("/api/auth/") ||
    request.cookies.has(SESSION_COOKIE_NAME) ||
    response.headers.getSetCookie().length > 0
  ) {
    response.headers.set("Cache-Control", PRIVATE_CACHE_CONTROL);
  }

  return response;
}

/**
 * 同意に紐づく計測 id を、いまの同意状態へ合わせる。
 *
 * @remarks
 * いつ配り、いつ消すかは `docs/spec/route/layout.function.md#the-measurement-id-is-issued-only-behind-consent`が
 * 持ちます。ここに書くのは、この関数でしか読めない実装上の判断だけです。
 *
 * `httpOnly` を付けません。読むのはブラウザ側で動く計測であり、サーバは配るだけだからです。
 *
 * 採番はここで行います。**同意を確かめてからでなければ呼べない**という制約が、判定と採番を
 * 同じ関数に置いて初めて読み取れる形になります。値そのものは推測されて困るものではなく、同じ
 * ブラウザからの訪問を繋ぐためだけの識別子です。
 *
 * @param request - 受信した要求
 * @param response - 書き換える応答
 * @param url - 要求の URL
 */
function syncMeasurementId(request: NextRequest, response: NextResponse, url: URL): void {
  const consent = parseConsentState(request.cookies.get(CONSENT_COOKIE_NAME)?.value);
  const issued = request.cookies.has(MEASUREMENT_ID_COOKIE_NAME);

  if (!allowsCategory(consent, CONSENT_CATEGORY.optional)) {
    if (issued) {
      response.cookies.delete(MEASUREMENT_ID_COOKIE_NAME);
    }

    return;
  }

  if (issued) {
    return;
  }

  response.cookies.set(MEASUREMENT_ID_COOKIE_NAME, crypto.randomUUID(), {
    httpOnly: false,
    maxAge: CONSENT_MAX_AGE_SECONDS,
    path: "/",
    sameSite: "lax",
    secure: url.protocol === "https:",
  });
}

/**
 * 許可した別 origin からの BFF への要求。preflight はここで答え、それ以外は CORS ヘッダを添える。
 *
 * @param request - 受信した要求
 * @param origin - 許可された送信元 origin
 * @returns 送出する応答
 */
async function openCors(request: NextRequest, origin: string): Promise<NextResponse> {
  if (request.method === "OPTIONS") {
    return new NextResponse(null, {
      status: 204,
      headers: preflightHeadersFor(
        origin,
        request.headers.get("access-control-request-method"),
        request.headers.get("access-control-request-headers"),
      ),
    });
  }

  const response = await authorize(request);

  for (const [key, value] of Object.entries(corsHeadersFor(origin))) {
    response.headers.set(key, value);
  }

  return response;
}

/**
 * Server Action の呼び出しかを判定する。
 *
 * @remarks
 * Next.js が action として扱う POST だけを含めます。それ以外の method は `Next-Action` を
 * 載せていても action として処理されないため、含めるとヘッダを足すだけで画面の前捌きを外せることに
 * なります。
 *
 * @param request - 受信した要求
 * @returns POST で `Next-Action` を載せていれば true
 */
function isServerActionCall(request: NextRequest): boolean {
  return request.method === "POST" && request.headers.has("next-action");
}

/**
 * 到達してよい役割を持たない要求を送り返し、それ以外を通す。
 *
 * @remarks
 * **Server Action の呼び出しは送り返さずに通します。** action の経路は redirect の応答を扱えず、
 * 送り返すと画面は汎用の失敗に落ちます。認証と役割の判定は action 自身が持ちます。
 *
 * @param request - 受信した要求
 * @returns 送出する応答
 */
async function authorize(request: NextRequest): Promise<NextResponse> {
  const url = new URL(request.url);
  const allowed = allowedRolesFor(url.pathname);

  if (allowed === null || isServerActionCall(request)) {
    return NextResponse.next();
  }

  const sealed = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await readOptimisticSession(sealed);

  if (session === null) {
    const login = new URL(LOGIN_PATH, url);
    login.searchParams.set("returnUrl", toSafeReturnUrl(`${url.pathname}${url.search}`));

    return NextResponse.redirect(login);
  }

  if (session.role === null) {
    // sample:replace-begin
    return url.pathname === "/onboarding"
      ? NextResponse.next()
      : NextResponse.redirect(new URL("/onboarding", url));
    // sample:replace-with
    // = return NextResponse.redirect(new URL(LOGIN_PATH, url));
    // sample:replace-end
  }
  if (!hasAllowedRole(session, allowed)) {
    return NextResponse.redirect(new URL(FALLBACK_PATH, url));
  }

  return NextResponse.next();
}

/**
 * Proxy を走らせる対象。
 *
 * @remarks
 * 静的アセットと画像最適化の経路を外します。認証の判断が要らないうえリクエスト数が最も多く、
 * ここへ処理を挟むと配信そのものが遅くなります。**外した経路には {@link PRIVATE_CACHE_CONTROL} も
 * 届きません** —— 画像最適化に載るのが公開画像だけであることが、その前提です。
 *
 * metadata ファイル（`robots.txt` / `sitemap.xml` / アイコン / OG 画像）も外します。いずれも誰でも
 * 開ける配信物で、前捌きが横取りする理由がありません。**綴りは末尾まで固定します** —— `icon` を
 * 接頭辞で外すと、その綴りで始まる画面を後から足したとき、その画面だけが前捌きを素通りします。
 *
 * `/api` は外しません。Route Handler も保護の対象になり得るためです。
 */
export const config = {
  // 文字列リテラルでしか書けない。Next.js はこの export を静的に読み、`String.raw` のような式では
  // 値を取れず build を止める。
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico$|icon$|apple-icon$|opengraph-image$|sitemap\\.xml$|robots\\.txt$).*)",
  ],
};
