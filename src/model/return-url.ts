import * as z from "zod/mini";

/**
 * 検証を通った復帰先を確定させるスキーマ。
 *
 * @remarks
 * {@link toSafeReturnUrl} を通った値だけがこの型になります。
 */
const safeReturnUrlSchema = z.string().brand<"safeReturnUrl">();

/** {@link toSafeReturnUrl} が組み立てた復帰先。 */
export type SafeReturnUrl = z.infer<typeof safeReturnUrlSchema>;

/** 復帰先が無いときに送る先。 */
const FALLBACK_RETURN_URL = "/";

/**
 * 解決先を確かめるための、到達し得ない origin。
 *
 * @remarks
 * `.invalid` は名前解決されないことが保証された予約 TLD（RFC 6761）です。判定に使うだけで
 * 接続はしませんが、実在の名前を借りると、その名前が将来別の意味を持ったときに判定が変わります。
 */
const PROBE_ORIGIN = "http://internal.invalid"; // DevSkim: ignore DS137138

/**
 * 未認証で弾いた利用者を、認証後に戻す先を検証する。
 *
 * @remarks
 * 復帰先はルートから始まるパスとして受け取ります。URL パーサで解決した origin を確認し、
 * 条件を満たす場合はパス、クエリ、フラグメントを返します。復帰先の規則は
 * `docs/design/auth.md` を参照してください。
 *
 * @param candidate - クエリや form から受け取った復帰先候補。文字列でない値もここへ届く
 * @returns 安全と判定した、解決済みの相対パス。判定に落ちたときは `/`
 */
export function toSafeReturnUrl(candidate: unknown): SafeReturnUrl {
  return safeReturnUrlSchema.parse(resolveReturnUrl(candidate));
}

/**
 * 候補を、通ってよい形へ倒す。
 *
 * @param candidate - 判定する値
 * @returns 通ってよいと判定した相対パス。判定に落ちたときは `/`
 */
function resolveReturnUrl(candidate: unknown): string {
  if (typeof candidate !== "string" || !candidate.startsWith("/")) {
    return FALLBACK_RETURN_URL;
  }

  const resolved = new URL(candidate, PROBE_ORIGIN);

  if (resolved.origin !== PROBE_ORIGIN) {
    return FALLBACK_RETURN_URL;
  }

  return `${resolved.pathname}${resolved.search}${resolved.hash}`;
}

/**
 * 認証や登録の入口を再び踏まずに、元の操作へ戻る先を確定する。
 * @param candidate - ログイン入口が受け取った復帰先
 * @returns 検証済みの復帰先
 */
export function toSignInReturnUrl(candidate: unknown): SafeReturnUrl {
  const first = new URL(toSafeReturnUrl(candidate), PROBE_ORIGIN);
  const destination =
    first.pathname === "/onboarding"
      ? toSafeReturnUrl(first.searchParams.get("returnUrl") ?? "/mypage")
      : toSafeReturnUrl(candidate);
  const final = new URL(destination, PROBE_ORIGIN);
  return final.pathname === "/login" ||
    final.pathname === "/onboarding" ||
    final.pathname.startsWith("/api/auth/")
    ? toSafeReturnUrl("/")
    : destination;
}
