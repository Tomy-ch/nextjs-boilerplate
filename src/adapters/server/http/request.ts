import "server-only";

import { type ZodType, z } from "zod";

import { assertRequestTargetWithinBudget } from "@/adapters/http/url-budget";
import { createAppError } from "@/errors/app-error";
import { ErrorKind } from "@/errors/error-kind";
import { withErrorDetails } from "@/errors/error-meta";

import { type CircuitBreaker, createCircuitBreaker } from "./circuit-breaker";
import { assertNoCredentialHeader, assertSpecWithinScope } from "./data-scope";
import { DEFAULT_PROFILE, type ResilienceProfile } from "./resilience-profile";
import { createRetryBudget, type RetryBudget } from "./retry-budget";
import {
  type AttemptOutcome,
  backoffDelayMs,
  isRetryableMethod,
  isRetryableOutcome,
  leavesAttemptOutcomeOpen,
  retryAfterDelayMs,
  toErrorKind,
  yieldsToOpenAttempt,
} from "./retry-policy";

/** 本文の符号化。JSON・form・multipart のうちどれか 1 つだけを指定できる。 */
type RequestPayload =
  | {
      /** 送信する本文。JSON として送る。 */
      body?: unknown;
      form?: never;
      multipart?: never;
    }
  | {
      body?: never;
      /**
       * 送信する本文。form として符号化して送る。
       *
       * @remarks
       * OAuth / OIDC の token endpoint は `application/x-www-form-urlencoded` を要求します
       * （RFC 6749 §4.1.3）。JSON を受け付けない相手が実在するため、符号化の選択をこの境界が持ちます。
       */
      form?: Readonly<Record<string, string>>;
      multipart?: never;
    }
  | {
      body?: never;
      form?: never;
      /**
       * 送信する本文。`multipart/form-data` として送る。
       *
       * @remarks
       * ファイルを受け取る口が multipart しか持たない場合に使います。JSON と違い、
       * 値がバイト列のままで運べます。
       */
      multipart?: FormData;
    };

/** 呼び出し 1 件の指定のうち、分類によらず共通のもの。 */
type BaseRequestSpec<T> = RequestPayload & {
  /**
   * 呼び出し先。base URL からの相対パス、または絶対 URL。
   *
   * @remarks
   * 絶対 URL は base URL へ繋がず、そのまま叩きます（{@link buildUrl}）。Discovery が返す
   * エンドポイントがこの形で届きます。
   */
  path: string;
  /** HTTP メソッド。既定は GET。 */
  method?: string;
  /**
   * クエリ文字列。
   *
   * @remarks
   * 配列を渡すと同じキーを繰り返して並べます。1 つの条件に複数の値を許す契約は、値を区切り
   * 文字で連結した 1 つの値ではなく繰り返しで受け取るためです。空配列は未指定として扱います。
   */
  searchParams?: Record<string, string | readonly string[] | undefined>;
  /**
   * この呼び出しに固有のヘッダ。
   *
   * @remarks
   * 認証ヘッダはここで組みません（`getBearerToken` が持ちます）。ここに置くのは、呼び出しごとに
   * 値の変わる契約上のヘッダだけです。
   */
  headers?: Readonly<Record<string, string>>;
  /**
   * 応答の検証スキーマ。
   *
   * 契約に載っている形であることを、内層へ渡す前にここで確かめる。バックエンドが契約どおりに
   * 返すことをこちらからは確かめられないため、契約破れを止める最後の地点がこの境界になる。
   */
  schema: ZodType<T>;
  /**
   * 冪等な呼び出しであることの宣言。
   *
   * POST / PATCH を再試行してよいのは、同じ要求が 2 度届いても結果が変わらないことを
   * 呼び出し側が保証したときだけ（Idempotency-Key の付与など）。
   */
  idempotent?: boolean;
  /**
   * 自動の再送が受けた `409` と `501` で、結果の定まらない前の試行の分類を上書きしないことの宣言。
   *
   * @remarks
   * 立てるのは、`409` を業務上の拒否と「同じ鍵の要求が処理中」の両方に充てるエンドポイントで、
   * 呼び出し側が初回の `409` を拒否と読む場合です。立てないと、処理中の `409` が拒否に見え、
   * 呼び出し側が新しい鍵で 2 つ目の操作を始め得ます。`409` を受けて取り直しや確かめ直しをする
   * 呼び出し側では立てません。その合図が届かなくなります。
   *
   * @defaultValue false
   */
  keepsOpenOutcome?: boolean;
};

/**
 * 主体を名乗らずに取れるものの指定。
 *
 * @remarks
 * 共有キャッシュへ入れられるのはこちらだけです。
 */
type PublicRequestSpec<T> = BaseRequestSpec<T> & {
  /** Next.js のキャッシュ指定。指定しなければキャッシュしない。 */
  cache?: RequestCache;
  /** キャッシュの再検証に使うタグ。 */
  tags?: readonly string[];
};

/**
 * 主体に紐づくものの指定。
 *
 * @remarks
 * **キャッシュの指定を型として持ちません**（[adapters の README](../../README.md)）。それでも
 * キャッシュしたい値の扱いは `docs/rules.md#data-classification`の「サーバへ保存されるキャッシュから
 * user-scoped な取得の口を引かない」が持ちます。
 */
export type UserScopedRequestSpec<T> = BaseRequestSpec<T> & {
  cache?: never;
  tags?: never;
  /**
   * 資格情報が取れなかったときに、認証を伴わずに送ってよい要求であることの宣言。
   *
   * @remarks
   * 契約がこの operation の `security` に `{}` を含めている（認証を任意と宣言している）場合だけ
   * 立てます。認証が要るかどうかは operation ごとに決まるので、client ではなく要求が持ちます。
   *
   * 立てても、取得できた資格情報は常に載せます。無効な資格情報を伏せて匿名として通すと、失効に
   * 気づかないまま別の主体として扱われるためです。
   */
  allowAnonymous?: boolean;
};

type RequestSpec<T> = PublicRequestSpec<T> | UserScopedRequestSpec<T>;

/**
 * 冪等キーを載せるヘッダ名。
 *
 * `idempotent: true` を宣言する要求は、このヘッダで鍵を渡す。綴りは契約の `IdempotencyKeyParam`。
 */
export const IDEMPOTENCY_KEY_HEADER = "Idempotency-Key";

/**
 * 主体を名乗らずに取れるものを運ぶ client。
 *
 * @remarks
 * 要求を 1 件送り、契約の形へ通した応答を返します。失敗はすべて分類済みのエラーになり、
 * 生の status は表に出ません。
 */
export type PublicHttpClient = {
  request<T>(spec: PublicRequestSpec<T>): Promise<T>;
};

/** {@link PublicHttpClient} の user-scoped 版。キャッシュの指定を受け取らない。 */
export type UserScopedHttpClient = {
  request<T>(spec: UserScopedRequestSpec<T>): Promise<T>;
};

/** 分類によらず要る、接続先ごとの実行環境。 */
type BaseClientDeps = {
  /** 接続先の起点となる URL。 */
  baseUrl: string;
  /**
   * 1 つの要求 URL に許すバイト数の上限。既定を持たない。
   *
   * @remarks
   * 何を数え、閾値をどこが持つかは [adapters](../../README.md#url-budget)が持ちます。
   */
  maxUrlBytes: number;
  /**
   * 接続先ごとの resilience 設定。
   *
   * @defaultValue `DEFAULT_PROFILE`
   */
  profile?: ResilienceProfile;
  /**
   * 差し替え可能な fetch。
   *
   * @remarks
   * 既定を `fetch` そのものではなく呼び出し時の解決にしています。client は接続先ごとに 1 つを長く
   * 使い回すため、生成時点の実装を握ると、後から差し込まれた実装（モックなど）に切り替わりません。
   *
   * @defaultValue `(input, init) => fetch(input, init)`
   */
  fetchImpl?: typeof fetch;
  /** 利用者側で試行を終える応答を専用接続で分類し、共有の障害判定から外す。 */
  classifyRejectedResponse?: (response: Response) => Error | undefined;
  /**
   * 経過時間を測る時計。既定は `performance.now`。
   *
   * @remarks
   * **壁時計を使いません。** 締切と遮断が見ているのは「どれだけ経ったか」であり、壁時計は
   * NTP の補正で前後へ飛びます。飛んだ幅がそのまま引き算に入るため、まだ余裕のある要求が
   * 期限切れとして捨てられたり、閉じたはずの遮断が即座に開いたりします。単調に進む時計だけが
   * この引き算に耐えます。
   */
  now?: () => number;
  /**
   * 壁時計。既定は `Date.now`。
   *
   * @remarks
   * `Retry-After` が日時で来たときの差にだけ使います。相手が名指しているのは実世界の時刻なので
   * （RFC 9110 §10.2.3）、ここだけは経過時間の時計では答えられません。
   */
  wallClockNow?: () => number;
  /**
   * 再試行の待ちに掛ける乱数。
   *
   * @defaultValue `Math.random`
   */
  random?: () => number;
  /**
   * 再試行までの待機。
   *
   * @defaultValue `setTimeout` で待つ Promise
   */
  sleep?: (ms: number) => Promise<void>;
};

/** 資格情報の解決方法。どちらか一方だけを指定できる。 */
type UserScopedCredential =
  | {
      /**
       * 認証済みの呼び出しに付ける Bearer の取得口。渡さなければ認証なしで送る。
       *
       * @remarks
       * 取得口は client の生成時に 1 度だけ渡します。認証が要るかどうかは operation ごとに決まるので、
       * 要求の `allowAnonymous` が運びます。
       * ヘッダの組み立てと `cookies()` を読む理由は [adapters の README](../../README.md) が持ちます。
       *
       * @returns 認証できないときは null
       */
      getBearerToken?: () => Promise<string | null>;
      bearerToken?: never;
    }
  | {
      getBearerToken?: never;
      /**
       * 解決済みの Bearer。
       *
       * @remarks
       * **session を確立する途中の 1 往復だけの口です**（[adapters の README](../../README.md)）。
       * 綴りを分けてあるのは、要求のたびに `cookies()` を読む形（上の `getBearerToken`）を外れる
       * 箇所を数えられるようにするためです。
       */
      bearerToken: string;
    };

/**
 * 主体を名乗らずに取れるものだけを運ぶ口。
 *
 * @remarks
 * **資格情報の口を持ちません。** 認証が要る接続先は {@link UserScopedClientDeps} を選びます。
 */
type PublicClientDeps = BaseClientDeps & {
  scope: "public";
  getBearerToken?: never;
  bearerToken?: never;
};

/** 主体に紐づくものを運ぶ口。 */
type UserScopedClientDeps = BaseClientDeps &
  UserScopedCredential & {
    scope: "user-scoped";
  };

const JSON_CONTENT_TYPE = "application/json";
const FORM_CONTENT_TYPE = "application/x-www-form-urlencoded";

const NO_CONTENT_STATUS = 204;

/**
 * 応答の本文を読む。
 *
 * @remarks
 * `204` は本文を持たないと HTTP が定めている（RFC 9110 §15.3.5）ため、読みに行きません。
 * 空の本文を JSON として解釈しようとすると構文エラーになり、成功した呼び出しが失敗として
 * 表に出ます。
 *
 * @param response - 読む対象の応答
 * @returns 本文が無ければ undefined、あれば JSON として読んだ値
 */
async function readBody(response: Response): Promise<unknown> {
  return response.status === NO_CONTENT_STATUS ? undefined : response.json();
}

/**
 * 契約が詳細識別子（`ErrorResponseWithDetails`）を宣言している status。
 *
 * @remarks
 * その宣言を持つ口だけが `details` を返せます。宣言が増えたらここも増えます。
 */
const UNPROCESSABLE_ENTITY_STATUS = 422;

/**
 * 失敗した応答のうち、詳細識別子だけを読む形。
 *
 * @remarks
 * `message` も `code` も読みません。
 */
const errorDetailsSchema = z.object({ details: z.array(z.string()).optional() });

/**
 * 失敗した応答から、接続先が名指しした項目名を読む。
 *
 * @remarks
 * 読めない本文は「詳細が無い」に畳み、元の失敗をすり替えません。
 *
 * @param response - 詳細を読む対象の失敗応答
 * @returns 名指しされた項目名。読めなければ空
 */
async function readErrorDetails(response: Response): Promise<readonly string[]> {
  if (response.status !== UNPROCESSABLE_ENTITY_STATUS) {
    return [];
  }

  try {
    const parsed = errorDetailsSchema.safeParse(await response.json());

    return parsed.success ? (parsed.data.details ?? []) : [];
  } catch {
    return [];
  }
}

/**
 * 指定された本文を、送出できる形と Content-Type の組へ変換する。本文が無ければ undefined。
 *
 * @param spec - 変換元の本文の指定
 * @returns 送出できるヘッダと本文の組。本文が無ければ undefined
 */
function encodePayload(
  spec: RequestPayload,
): { headers: Record<string, string>; body: BodyInit } | undefined {
  if (spec.multipart !== undefined) {
    // Content-Type を組みません。multipart は各部を区切る境界文字列を header に含める必要があり、
    // その値を決めるのは本文を直列化する runtime です。手で付けると本文の境界と食い違います。
    return { headers: {}, body: spec.multipart };
  }

  if (spec.form !== undefined) {
    return {
      headers: { "Content-Type": FORM_CONTENT_TYPE },
      body: new URLSearchParams(spec.form).toString(),
    };
  }

  if (spec.body !== undefined) {
    return { headers: { "Content-Type": JSON_CONTENT_TYPE }, body: JSON.stringify(spec.body) };
  }

  return undefined;
}

/** 絶対 URL かどうか。`http` / `https` で始まるものだけを絶対と見なす。 */
const ABSOLUTE_URL_PATTERN = /^https?:\/\//i;

/**
 * パスを 1 階層上へ畳む区間。
 *
 * @remarks
 * `.` と `..` は URL の正規化で消費され、**組み立てたはずの路と違う路を叩かせます。**
 * 呼び出し側は可変の区間を `encodeURIComponent` で包みますが、この 2 つは符号化しても
 * そのまま残るため（どちらも未予約文字だけでできています）、包んだだけでは止まりません。
 *
 * 先頭を `/` で始めるのは、検査に掛ける前に路が正規化されているためです（{@link assertNoDotSegment}）。
 */
const DOT_SEGMENT_PATTERN = /\/\.{1,2}(?:\/|$)/;

/**
 * 路を組み立てる前に、畳み込む区間が無いことを確かめる。
 *
 * @remarks
 * **検査と先頭 `/` の補いを 1 つにしています。** 検査を通さずに路を組み立てる書き方が作れなく
 * なります。
 *
 * 弾いたものは `invalid-argument` です。接続先の不調ではなく、渡された値が路として成り立って
 * いないためで、再試行しても結果は変わりません。
 *
 * @param path - 検査する路
 * @returns 先頭を `/` で揃えた、畳み込む区間を含まない路
 * @throws 畳み込む区間を含むとき
 */
function assertNoDotSegment(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;

  if (DOT_SEGMENT_PATTERN.test(normalized)) {
    throw createAppError(ErrorKind.INVALID_ARGUMENT, {
      cause: new Error("路を畳む区間は接続先の路に含められません"),
    });
  }

  return normalized;
}

/**
 * 接続先とパスを繋ぐ。
 *
 * @remarks
 * **接続先が持つパスを残します。** `new URL(path, baseUrl)` は絶対パスを渡すと base の path を
 * 捨てるため、`https://idp.example.com/realms/foo` のようにパスを持つ接続先では、その部分が
 * 落ちた URL を叩くことになります。OIDC の issuer は路を持ち得るもので（Discovery 1.0 §4 は
 * issuer にパスを連結した位置を well-known の場所と定めています）、実物の IdP でも起こります。
 *
 * **絶対 URL はそのまま使います。** Discovery が返す各エンドポイントは絶対 URL であり、それを
 * 接続先へ繋ぎ直す意味がありません。組み立てていない路なので、畳み込みの検査も掛けません。
 *
 * @param baseUrl - 接続先の base URL
 * @param path - 繋ぐ相対パス、または絶対 URL
 * @param searchParams - 付与するクエリ
 * @returns 組み立てた URL
 */
function buildUrl(
  baseUrl: string,
  path: string,
  searchParams?: RequestSpec<unknown>["searchParams"],
): URL {
  const url = ABSOLUTE_URL_PATTERN.test(path)
    ? new URL(path)
    : new URL(`${baseUrl.replace(/\/$/, "")}${assertNoDotSegment(path)}`);

  for (const [key, value] of Object.entries(searchParams ?? {})) {
    if (value === undefined) {
      continue;
    }

    for (const single of typeof value === "string" ? [value] : value) {
      url.searchParams.append(key, single);
    }
  }

  return url;
}

/** 失敗した試行の、呼び出し側へ投げるエラーの元になる分類。 */
type AttemptFailure = {
  readonly error: Error;
  readonly kind: ErrorKind;
  readonly details: readonly string[];
};

/**
 * 結果の定まらない試行として、次の試行へ持ち越す失敗を選ぶ。
 *
 * @param spec - 呼び出しの指定
 * @param outcome - 今回の試行の結果
 * @param failure - 今回の試行の失敗
 * @param carried - 前の試行から持ち越した失敗。無ければ null
 * @returns 持ち越す失敗。{@link BaseRequestSpec.keepsOpenOutcome} を宣言しない呼び出しでは常に null
 */
function carryOpenFailure(
  spec: RequestSpec<unknown>,
  outcome: AttemptOutcome,
  failure: AttemptFailure,
  carried: AttemptFailure | null,
): AttemptFailure | null {
  if (spec.keepsOpenOutcome !== true) {
    return null;
  }

  return leavesAttemptOutcomeOpen(outcome) ? failure : carried;
}

/**
 * 今回の試行で終わるときに、呼び出し側へ伝える失敗を選ぶ。
 *
 * @param path - エラー時のメッセージに含める呼び出し先
 * @param outcome - 今回の試行の結果
 * @param failure - 今回の試行の失敗
 * @param carried - 持ち越した、結果の定まらない失敗。無ければ null
 * @returns 伝える失敗。前の試行に譲る応答なら、持ち越した失敗の分類
 */
function failureToReport(
  path: string,
  outcome: AttemptOutcome,
  failure: AttemptFailure,
  carried: AttemptFailure | null,
): AttemptFailure {
  if (carried === null || !yieldsToOpenAttempt(outcome)) {
    return failure;
  }

  return {
    ...carried,
    error: new Error(
      `${path} の再送が ${outcome.status} を受けましたが、前の試行の結果が定まっていません`,
      { cause: carried.error },
    ),
  };
}

/**
 * バックエンドへの接続を 1 か所に集約したクライアントを作る。
 *
 * @remarks
 * 生の `fetch` を上位層へ散らさないための境界です。timeout・再試行・遮断・応答の検証・
 * エラーの正規化をここだけが持つことで、呼び出し側は「失敗したときに何が起きるか」を
 * 呼び出しごとに設計せずに済みます。
 *
 * @param deps - 接続先ごとの実行環境。`scope` が `"public"` か `"user-scoped"` かで受け取れる項目が変わる
 * @returns `scope` に応じた client
 */
export function createHttpClient(deps: PublicClientDeps): PublicHttpClient;
/**
 * user-scoped の接続先を運ぶ client を作る。
 *
 * @param deps - 接続先ごとの実行環境。資格情報の口（`getBearerToken` / `bearerToken`）を持てる
 * @returns user-scoped の client
 */
export function createHttpClient(deps: UserScopedClientDeps): UserScopedHttpClient;
export function createHttpClient({
  scope,
  baseUrl,
  maxUrlBytes,
  getBearerToken,
  bearerToken,
  profile = DEFAULT_PROFILE,
  fetchImpl = (input, init) => fetch(input, init),
  classifyRejectedResponse,
  now = () => performance.now(),
  wallClockNow = Date.now,
  random = Math.random,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: PublicClientDeps | UserScopedClientDeps): PublicHttpClient | UserScopedHttpClient {
  const breaker: CircuitBreaker = createCircuitBreaker(profile.breaker, now);
  const budget: RetryBudget = createRetryBudget(profile.retryBudgetRatio);

  /**
   * 認証ヘッダを解決する。認証を要する要求で認証できなければ、送らずに投げる。
   *
   * @remarks
   * 再試行の外側で 1 度だけ呼びます。試行のたびに解決すると、認証できないことが接続の失敗と
   * 同じ扱いになり、通るはずのない要求を最大試行回数ぶん送ります。
   *
   * **接続先と origin が違えば載せません。** 絶対 URL を渡された要求は接続先を離れるため、
   * 載せると資格情報がその宛先へ渡ります。宛先は Discovery のような外の応答から来ることが
   * あり、呼び出し側が相対パスしか渡さない慣習だけでは止まりません。
   *
   * @param url - 認証ヘッダを載せる対象の URL
   * @param allowAnonymous - 資格情報が取れなくても送ってよい要求か
   * @returns 載せるヘッダの組。認証を要さない・匿名で通す場合は空
   */
  async function authorizationHeader(
    url: URL,
    allowAnonymous: boolean,
  ): Promise<Record<string, string>> {
    const carriesCredential = getBearerToken !== undefined || bearerToken !== undefined;

    if (!carriesCredential || url.origin !== new URL(baseUrl).origin) {
      return {};
    }

    const token = bearerToken ?? (await getBearerToken?.()) ?? null;

    if (token === null) {
      if (allowAnonymous) {
        return {};
      }

      throw createAppError(ErrorKind.UNAUTHENTICATED, {
        cause: new Error(`認証が要る要求です: ${url}`),
      });
    }

    return { Authorization: `Bearer ${token}` };
  }

  /**
   * 1 回分の試行として要求を送る。
   *
   * @param url - 送信先の URL
   * @param spec - 呼び出し 1 件の指定
   * @param signal - 全体の期限と合成する中断信号
   * @param authorization - 付与する認証ヘッダ
   * @returns 接続先からの応答
   */
  async function attempt(
    url: URL,
    spec: RequestSpec<unknown>,
    signal: AbortSignal,
    authorization: Record<string, string>,
  ): Promise<Response> {
    const timeout = AbortSignal.timeout(profile.perAttemptTimeoutMs);
    const payload = encodePayload(spec);

    return fetchImpl(url.toString(), {
      method: spec.method ?? "GET",
      signal: AbortSignal.any([signal, timeout]),
      headers: { ...payload?.headers, ...spec.headers, ...authorization },
      body: payload?.body,
      cache: spec.cache,
      next: spec.tags === undefined ? undefined : { tags: [...spec.tags] },
    });
  }

  /**
   * 一回の試行結果を分類し、接続先の応答として記録する。
   * @param url - 送信先
   * @param spec - 呼び出しの指定
   * @param signal - 要求全体の中断信号
   * @param authorization - この要求に付ける認証ヘッダ
   * @returns 成功応答、または再試行の判断に使う失敗の分類
   * @throws 接続先固有の拒否を受け取ったとき
   */
  async function sendAttempt(
    url: URL,
    spec: RequestSpec<unknown>,
    signal: AbortSignal,
    authorization: Record<string, string>,
  ) {
    let response: Response;
    try {
      response = await attempt(url, spec, signal, authorization);
    } catch (cause) {
      const error = cause instanceof Error ? cause : new Error(String(cause));
      const kind = signal.aborted ? ErrorKind.CANCELED : ErrorKind.UNAVAILABLE;
      breaker.record(false);
      budget.record(false);
      return { status: "failed" as const, response: undefined, error, kind, details: [] };
    }

    if (response.ok) {
      breaker.record(true);
      budget.record(true);
      return { status: "ok" as const, response };
    }

    const rejection = classifyRejectedResponse?.(response);
    if (rejection !== undefined) {
      breaker.record(true);
      budget.record(true);
      throw rejection;
    }
    breaker.record(false);
    budget.record(false);
    return {
      status: "failed" as const,
      response,
      error: new Error(`${spec.method ?? "GET"} ${spec.path} が失敗しました`),
      kind: toErrorKind(response.status),
      details: await readErrorDetails(response),
    };
  }

  return {
    async request<T>(spec: RequestSpec<T>): Promise<T> {
      assertSpecWithinScope(scope, spec);
      assertNoCredentialHeader(spec.headers);

      const url = buildUrl(baseUrl, spec.path, spec.searchParams);

      // 遮断の判定より先に確かめる。予算を超えた要求は接続先の状態によらず通らないため、
      // 遮断中に投げる `unavailable` で覆うと、直せる入力の誤りが一時的な障害に見える。
      assertRequestTargetWithinBudget(`${url.pathname}${url.search}`, maxUrlBytes);

      if (!breaker.canAttempt()) {
        throw createAppError(ErrorKind.UNAVAILABLE, {
          cause: new Error(`接続先が遮断されています: ${spec.path}`),
        });
      }

      const authorization = await authorizationHeader(
        url,
        "allowAnonymous" in spec && spec.allowAnonymous === true,
      );
      const deadline = now() + profile.overallTimeoutMs;
      const overall = AbortSignal.timeout(profile.overallTimeoutMs);
      const retryable = isRetryableMethod(spec.method ?? "GET", spec.idempotent ?? false);
      let lastFailure: AttemptFailure = {
        error: new Error(`応答がありません: ${spec.path}`),
        kind: ErrorKind.UNAVAILABLE,
        details: [],
      };
      let openFailure: AttemptFailure | null = null;

      for (let count = 1; count <= profile.maxAttempts; count += 1) {
        const result = await sendAttempt(url, spec, overall, authorization);
        if (result.status === "ok") {
          return parse(spec.schema, await readBody(result.response), spec.path);
        }
        const { response } = result;
        const outcome = { status: response?.status };

        openFailure = carryOpenFailure(spec, outcome, result, openFailure);
        lastFailure = failureToReport(spec.path, outcome, result, openFailure);

        const canRetry =
          retryable &&
          count < profile.maxAttempts &&
          isRetryableOutcome(outcome) &&
          budget.canRetry() &&
          !overall.aborted;

        if (!canRetry) {
          break;
        }

        const delay =
          retryAfterDelayMs(response?.headers.get("Retry-After") ?? null, wallClockNow()) ??
          backoffDelayMs(count, random);

        // 待った先が全体の期限を越えるなら、待たずに諦める。期限に間に合わない再試行は
        // 接続先へ負荷を足すだけで、呼び出し側には何も返せない。
        if (now() + delay >= deadline) {
          break;
        }

        await sleep(delay);
      }

      const { error, kind, details } = lastFailure;

      throw createAppError(kind, {
        cause: details.length === 0 ? error : withErrorDetails(error, details),
      });
    },
  };
}

/**
 * 応答を契約の形へ突き合わせる。
 *
 * @remarks
 * 検証に失敗した応答は契約破れであり、通信の失敗と区別して `internal` として扱います。
 * 送り直しても直らないため再試行の対象にもしません。
 *
 * @typeParam T - 検証に使うスキーマが表す型
 * @param schema - 突き合わせに使う検証スキーマ
 * @param payload - 検証する応答の本文
 * @param path - エラー時のメッセージに含める呼び出し先
 * @returns 検証を通った値
 */
function parse<T>(schema: ZodType<T>, payload: unknown, path: string): T {
  const result = schema.safeParse(payload);

  if (!result.success) {
    throw createAppError(ErrorKind.INTERNAL, {
      cause: new Error(`応答が契約と一致しません: ${path}`, { cause: result.error }),
    });
  }

  return result.data;
}
