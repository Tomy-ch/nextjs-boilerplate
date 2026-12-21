import "server-only";

import { createRandomToken } from "./random-token";

const IDLE_TTL = 10 * 60 * 1000;
const CHALLENGE_TTL = 3 * 60 * 1000;
const MAX_BROWSERS = 1_000;

export type SessionBinding = { readonly browser: string; readonly generation: string };

type Stage = "idle" | "federation" | "running" | "totp" | "pending" | "active";
type Attempt = {
  generation: string;
  formKey: string;
  stage: Stage;
  expiresAt: number;
  challengeDeadline: number;
  continuation?: string | undefined;
  returnUrl?: string;
  retryAt?: number;
};

const storeKey = Symbol.for("njbp.local-sign-in.attempts");
const runtime: typeof globalThis & { [storeKey]?: Map<string, Attempt> } = globalThis;
runtime[storeKey] ??= new Map();
const attempts = runtime[storeKey];
/**
 * 期限内の試行を読み出す。
 * @param browser - ブラウザ参照
 * @returns 現在の試行。期限切れの追加入力は入力前の状態へ戻す
 */
function readAttempt(browser: string | undefined): Attempt | undefined {
  if (browser === undefined) return undefined;
  const attempt = attempts.get(browser);
  if (attempt !== undefined && attempt.expiresAt <= Date.now()) {
    if (attempt.stage === "totp") {
      const idle = makeAttempt("idle");
      attempts.set(browser, idle);
      return idle;
    }
    attempts.delete(browser);
    return undefined;
  }
  return attempt;
}
/**
 * 新しい世代の試行を組み立てる。
 * @param stage - 開始時の段階
 * @returns 新しい試行
 */
function makeAttempt(stage: Stage): Attempt {
  const now = Date.now();
  return {
    generation: createRandomToken(),
    formKey: createRandomToken(),
    stage,
    expiresAt: now + IDLE_TTL,
    challengeDeadline: now + CHALLENGE_TTL,
  };
}
/**
 * ログイン開始前のブラウザ参照を発行する。
 * @returns 容量に達している場合は null
 */
export function createBrowserAttempt(): string | null {
  for (const browser of attempts.keys()) readAttempt(browser);
  if (attempts.size >= MAX_BROWSERS) return null;
  const browser = createRandomToken();
  attempts.set(browser, makeAttempt("idle"));
  return browser;
}
/**
 * 現在の段階と画面に渡せる試行情報を取得する。
 * @param browser - ブラウザ参照
 * @returns 期限内の状態。継続値は含めない
 */
export function readBrowserAttempt(browser: string | undefined) {
  const attempt = readAttempt(browser);
  if (attempt === undefined) return null;
  const { stage, formKey, returnUrl, retryAt, generation } = attempt;
  return { stage, formKey, returnUrl, retryAt, generation };
}
/**
 * 新しい認証試行で現在の試行を置き換える。
 * @param browser - ブラウザ参照
 * @param stage - 要求する認証経路の初期段階
 * @param formKey - 所有フォームの一時値
 * @returns 現在の要求を受理した世代。通常・登録用のセッションは終了が先
 */
export function beginBrowserAttempt(
  browser: string,
  stage: "federation" | "running",
  formKey?: string,
) {
  const current = readAttempt(browser);
  if (
    current === undefined ||
    current.stage === "pending" ||
    current.stage === "active" ||
    (current.retryAt ?? 0) > Date.now() ||
    (formKey !== undefined && (formKey !== current.formKey || current.stage !== "idle"))
  ) {
    return null;
  }
  const attempt = makeAttempt(stage);
  attempts.set(browser, attempt);
  return { browser, generation: attempt.generation };
}
/**
 * 認証の戻り値やセッションが現行の世代と段階にあるか確認する。
 * @param binding - ブラウザと試行世代の組
 * @param stage - 必要な段階
 * @returns 現在も受理できる場合は true
 */
export function currentSessionBinding(binding: SessionBinding, stage: Stage): boolean {
  const attempt = readAttempt(binding.browser);
  return attempt?.generation === binding.generation && attempt.stage === stage;
}
/**
 * 現在の試行が期待した段階にあるときだけ次の段階へ移す。
 * @param binding - ブラウザと試行世代の組
 * @param from - 期待する段階
 * @param to - 移行先
 * @param expiresAt - 資格情報が使える上限
 * @returns 変更できた場合は true
 */
export function advanceSessionBinding(
  binding: SessionBinding,
  from: Stage,
  to: Stage,
  expiresAt?: number,
): boolean {
  const attempt = readAttempt(binding.browser);
  if (
    attempt?.generation !== binding.generation ||
    attempt.stage !== from ||
    (expiresAt !== undefined && expiresAt <= Date.now())
  )
    return false;
  attempt.stage = to;
  attempt.formKey = createRandomToken();
  if (expiresAt !== undefined) attempt.expiresAt = expiresAt;
  return true;
}
/**
 * 現在の試行に最新の継続値を保管する。
 * @param binding - 応答元の試行
 * @param continuation - サーバー側だけで保持する継続値
 * @param expiresAt - 上流が返した期限
 * @param returnUrl - 認証完了後の復帰先
 * @returns 元の試行期限内で保管できた場合は true
 */
export function setChallenge(
  binding: SessionBinding,
  continuation: string,
  expiresAt: number,
  returnUrl?: string,
) {
  const attempt = readAttempt(binding.browser);
  if (attempt?.generation !== binding.generation || attempt.stage !== "running") return false;
  const deadline = Math.min(expiresAt, attempt.challengeDeadline);
  if (!Number.isFinite(deadline) || deadline <= Date.now()) return false;
  Object.assign(attempt, {
    stage: "totp",
    continuation,
    expiresAt: deadline,
    formKey: createRandomToken(),
    returnUrl,
  });
  return true;
}
/**
 * 同じフォームからの継続値を一度だけ消費する。
 * @param browser - ブラウザ参照
 * @param formKey - 追加入力フォームの一時値
 * @returns 現在の継続値と世代
 */
export function takeChallenge(browser: string, formKey: string) {
  const attempt = readAttempt(browser);
  if (
    attempt?.stage !== "totp" ||
    attempt.formKey !== formKey ||
    attempt.continuation === undefined
  )
    return null;
  const { generation, continuation, returnUrl } = attempt;
  attempt.stage = "running";
  attempt.continuation = undefined;
  return { binding: { browser, generation }, continuation, returnUrl };
}
/**
 * 現在の試行を無効にして入力前の状態へ戻す。
 * @param browser - ブラウザ参照
 * @param generation - 変更を許す現在の世代
 * @param retryAt - 次の試行を受理できる時刻
 * @returns 現在の世代を変更できた場合は true
 */
export function resetBrowserAttempt(
  browser: string,
  generation?: string,
  retryAt?: number,
): boolean {
  const current = readAttempt(browser);
  if (current === undefined || (generation !== undefined && current.generation !== generation)) {
    return false;
  }
  const idle = makeAttempt("idle");
  idle.retryAt = retryAt ?? current.retryAt;
  idle.expiresAt = Math.max(idle.expiresAt, idle.retryAt ?? 0);
  attempts.set(browser, idle);
  return true;
}
