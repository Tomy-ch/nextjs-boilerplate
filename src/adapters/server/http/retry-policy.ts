import { ErrorKind } from "@/errors/error-kind";

/** 再試行してよい HTTP メソッド。副作用が冪等であることが根拠。 */
const IDEMPOTENT_METHODS: readonly string[] = ["GET", "HEAD", "PUT", "DELETE", "OPTIONS"];

const BASE_DELAY_MS = 100;
const MAX_DELAY_MS = 2_000;
const MS_PER_SECOND = 1_000;
const DELAY_SECONDS = /^\d+$/;
const HTTP_DATE_DAY_NAME = /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)/;

/** 再試行の判断に必要な 1 回分の結果。 */
export type AttemptOutcome = {
  /** 応答が返った場合の HTTP status。通信自体が失敗したなら undefined。 */
  status?: number;
};

/**
 * メソッドが再試行の対象かを返す。
 *
 * @remarks
 * `POST` / `PATCH` は既定で対象外です。同じ要求を 2 度送ってよいかは呼び出し側の設計に
 * 属し、adapters からは判断できません。冪等性を担保した呼び出しだけが明示的に opt-in します。
 *
 * @param method - 検査する HTTP メソッド
 * @param idempotent - 呼び出し側が冪等性を保証しているか
 * @returns 再試行の対象か
 */
export function isRetryableMethod(method: string, idempotent: boolean): boolean {
  return idempotent || IDEMPOTENT_METHODS.includes(method.toUpperCase());
}

/**
 * 応答が再試行に値するかを返す。
 *
 * @remarks
 * 応答が無い失敗、`429`、`5xx` を再試行の候補にします。再送できるメソッドかどうかは
 * {@link isRetryableMethod} で判定します。
 *
 * @returns 再試行に値するか
 */
export function isRetryableOutcome({ status }: AttemptOutcome): boolean {
  if (status === undefined) {
    return true;
  }

  return status === 429 || status >= 500;
}

/**
 * 試行が、要求の結果を定めないまま終わったかを返す。
 *
 * @remarks
 * 応答が無い失敗、`429`、`501` 以外の `5xx` です。`501` は再試行の候補ですが、接続先が
 * その操作を持たないという答えなので、結果は定まっています。
 *
 * @param outcome - 1 回分の試行の結果
 * @returns 結果が定まっていなければ true
 */
export function leavesAttemptOutcomeOpen(outcome: AttemptOutcome): boolean {
  return isRetryableOutcome(outcome) && outcome.status !== 501;
}

/**
 * 再送が受けた応答が、結果の定まらない前の試行に分類を譲るかを返す。
 *
 * @remarks
 * `409` は前の試行がまだ処理中であることも表し、`501` は再送した先が答えただけです。どちらも、
 * 前の試行が成立したかを教えません。
 *
 * @param outcome - 再送の結果
 * @returns 前の試行の分類を残すなら true
 */
export function yieldsToOpenAttempt({ status }: AttemptOutcome): boolean {
  return status === 409 || status === 501;
}

/**
 * 次の試行までの待ち時間。
 *
 * @remarks
 * full jitter（0 から上限までの一様乱数）を使います。指数関数的に伸ばすだけでは、同時に
 * 失敗した呼び出しが同じ間隔で足並みを揃えて再送し、復旧しかけた接続先を再び倒します。
 *
 * @param attempt - 完了した試行の回数（1 始まり）
 * @param random - 0 以上 1 未満の乱数を返す関数。呼び出し側が渡す
 * @returns 待ち時間（ミリ秒）
 */
export function backoffDelayMs(attempt: number, random: () => number): number {
  const ceiling = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** (attempt - 1));

  return Math.floor(random() * ceiling);
}

/**
 * `Retry-After` ヘッダが指示する待ち時間。
 *
 * @remarks
 * 接続先が待ち時間を明示しているなら、こちらの backoff より優先します。RFC 9110 の
 * delay-seconds（数字だけの秒数）と HTTP-date の両形式を受け付け、それ以外の値は空・小数・
 * 符号つきも含めて指示なしとして扱います。過去の日時は待ち時間 0 です。HTTP-date は 3 つの
 * 形式がどれも曜日名で始まるので、それで始まらない値を `Date.parse` の寛容な解釈へ渡しません。
 *
 * @param header - ヘッダの値。無い場合は null
 * @param now - 現在時刻のミリ秒。HTTP-date 形式の解釈に使う
 * @returns 待ち時間（ミリ秒）。指示が無い・解釈できないとき（負の秒数を含む）は null
 */
export function retryAfterDelayMs(header: string | null, now: number): number | null {
  if (header === null) {
    return null;
  }

  const value = header.trim();

  if (DELAY_SECONDS.test(value)) {
    return Number(value) * MS_PER_SECOND;
  }

  if (!HTTP_DATE_DAY_NAME.test(value)) {
    return null;
  }

  const at = Date.parse(value);

  if (Number.isNaN(at)) {
    return null;
  }

  return Math.max(0, at - now);
}

/**
 * HTTP status をプロトコル非依存の分類へ写す。
 *
 * @remarks
 * 表に無い status は `internal` へ矯正します。分類できない応答を素通しすると、生の status が
 * 上位層へ漏れます。対応表の出所は[同区画の README](README.md)。
 *
 * @param status - 変換元の HTTP status
 * @returns 対応する分類
 */
export function toErrorKind(status: number): ErrorKind {
  switch (status) {
    case 400:
      return ErrorKind.INVALID_ARGUMENT;
    case 401:
      return ErrorKind.UNAUTHENTICATED;
    case 403:
      return ErrorKind.PERMISSION_DENIED;
    case 404:
      return ErrorKind.NOT_FOUND;
    case 409:
      return ErrorKind.CONFLICT;
    case 413:
      return ErrorKind.PAYLOAD_TOO_LARGE;
    case 414:
      return ErrorKind.URI_TOO_LONG;
    case 415:
      return ErrorKind.UNSUPPORTED_MEDIA_TYPE;
    case 422:
      return ErrorKind.VALIDATION;
    case 429:
      return ErrorKind.TOO_MANY_REQUESTS;
    case 499:
      return ErrorKind.CANCELED;
    case 501:
      return ErrorKind.UNIMPLEMENTED;
    case 503:
      return ErrorKind.UNAVAILABLE;
    default:
      return ErrorKind.INTERNAL;
  }
}
