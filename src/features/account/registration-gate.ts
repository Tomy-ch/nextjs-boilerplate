import { redirect } from "next/navigation";

import { findRegistration } from "@/adapters/server/api/users";
import { isUnauthenticated } from "@/errors/app-error";
import { loginPath } from "@/features/auth/facade/paths";
import { toSafeReturnUrl } from "@/model/return-url";

import { onboardingPath } from "./paths";

/**
 * 利用者として登録済みの主体であることを、画面を描く前に確かめる。
 *
 * @remarks
 * **保護された画面の入口はここを通します。** 各画面が同じ判定を書き写すと、条件が 1 箇所ずつ
 * ずれていきます。判定そのもの（session の検証と登録の有無）は `adapters` が持ち、ここが持つのは
 * **入れなかった主体をどこへ送るか**だけです。
 *
 * 認証と登録で送り先を分けます。ログインでは登録は済まず、登録は認証されていないと始められない
 * ためです。
 *
 * 判定に要る取得と、その費用は [README](./README.md) の運用が持ちます。
 *
 * @param returnTo - 認証・登録を終えた利用者を戻す先
 */
export async function requireRegisteredUser(returnTo: string): Promise<void> {
  const registration = await findRegistration().catch((cause: unknown) => {
    if (isUnauthenticated(cause)) redirect(loginPath(returnTo));
    throw cause;
  });

  if (registration === "unauthenticated") {
    redirect(loginPath(returnTo));
  }

  if (registration === "unregistered" || registration === "ready") {
    redirect(onboardingPath(returnTo));
  }
}

/**
 * 登録用の画面で出せる操作を判定する。
 *
 * @remarks
 * まだ登録できる主体だけにフォームを見せる。登録済みでロール未確定ならログイン継続へ進め、
 * 通常セッションで登録済みなら復帰先に戻す。
 * @param returnTo - 認証後に戻す先
 */
export async function requireUnregisteredUser(returnTo: string): Promise<"unregistered" | "ready"> {
  const registration = await findRegistration().catch((cause: unknown) => {
    if (isUnauthenticated(cause)) redirect(loginPath(returnTo));
    throw cause;
  });

  if (registration === "unauthenticated") {
    redirect(loginPath(returnTo));
  }

  if (registration === "registered") {
    redirect(toSafeReturnUrl(returnTo));
  }

  return registration;
}
