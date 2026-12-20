import { toSafeReturnUrl } from "@/model/return-url";

/**
 * 登録（オンボーディング）。
 *
 * @remarks
 * マイページの下ではなく認証の側に置きます。ここを通る利用者はまだ利用者の記録を持たず、
 * マイページを含む保護された画面のどれも開けないためです。
 */
export const ONBOARDING_PATH = "/onboarding";

/**
 * 登録を促す行き先を組む。
 *
 * @remarks
 * 戻り先は、`toSafeReturnUrl` が検証した結果をクエリに載せます。自サイトの導線が外部の URL へ
 * 遷移しないための検証は `model` が持ち、ここでは URL の組み立てだけを行います。
 *
 * @param returnTo - 登録後に戻す先。`toSafeReturnUrl` の検証で退けられた値には `/` を使う
 * @returns 登録画面の URL
 */
export function onboardingPath(returnTo: string): string {
  return `${ONBOARDING_PATH}?returnUrl=${encodeURIComponent(toSafeReturnUrl(returnTo))}`;
}
