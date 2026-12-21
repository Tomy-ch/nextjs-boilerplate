import "server-only";

import {
  PostSignInChallengesBody,
  PostSignInChallengesResponse,
  PostSignInsBody,
  PostSignInsResponse,
} from "../../gen/api/endpoints.zod";
import { getSignInClient } from "../http/sign-in-client";
/**
 * 利用者の入力を GBP の認証開始へ一度だけ中継する。
 * @param attemptId - BFF が発行した新しい試行識別子
 * @param loginId - 利用者のログイン識別子
 * @param password - この呼び出しだけで使う入力
 * @returns 認証完了または追加入力の契約応答
 */
export function startSignIn(attemptId: string, loginId: string, password: string) {
  const body = PostSignInsBody.parse({ attemptId, loginId, password });
  return getSignInClient().request({
    method: "POST",
    path: "/v1/sign-ins",
    body,
    schema: PostSignInsResponse,
  });
}
/**
 * 最新の継続値を使って認証コードを一度だけ中継する。
 * @param attemptId - 当初の試行識別子
 * @param continuation - サーバー側で消費した継続値
 * @param code - 利用者が入力した六桁の文字列
 * @returns 認証完了または次の追加入力の契約応答
 */
export function continueSignIn(attemptId: string, continuation: string, code: string) {
  const body = PostSignInChallengesBody.parse({ attemptId, continuation, challenge: "totp", code });
  return getSignInClient().request({
    method: "POST",
    path: "/v1/sign-ins/challenges",
    body,
    schema: PostSignInChallengesResponse,
  });
}
