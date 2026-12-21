import "server-only";

import { getApiConfig } from "@/config/api/api.server";
import { getHttpConfig } from "@/config/http/http.server";

import { GetUsersMeRegistrationStatusResponse } from "../../gen/api/endpoints.zod";
// eslint-disable-next-line project-rules/no-client-outside-connection-port -- cookie 確立前の本人照会にだけ使う。
import { createHttpClient } from "../http/request";
import type { getRegistrationClient } from "../http/user-scoped-client";

/**
 * GBP の契約で本人の登録状態を照会する。
 * @param client - 本人の登録状態を読み取れるクライアント
 * @returns バックエンドが返した登録状態
 */
export async function readRegistrationStatus(client: ReturnType<typeof getRegistrationClient>) {
  const { status } = await client.request({
    path: "/v1/users/me/registration-status",
    schema: GetUsersMeRegistrationStatusResponse,
  });
  return status;
}

/**
 * 登録用 cookie を発行する前にだけ、認証応答の Bearer で本人の状態を引く。
 *
 * @remarks
 * 明示的な Bearer はこの 1 往復に限る。ロール確認は cookie から資格情報を取り直せるリクエストで行う。
 * @param accessToken - この照会を開始した認証結果の Access Token
 * @returns 認証した主体の登録状態
 */
export function fetchInitialRegistrationStatus(accessToken: string) {
  return readRegistrationStatus(
    createHttpClient({
      scope: "user-scoped",
      baseUrl: getApiConfig().baseUrl,
      maxUrlBytes: getHttpConfig().maxUrlBytes,
      bearerToken: accessToken,
    }),
  );
}
