import "server-only";

import { SESSION_ROLE, type SessionRole } from "@/model/session";

import { GetUsersMeRolesResponse } from "../../gen/api/endpoints.zod";
import { getRegistrationClient } from "../http/user-scoped-client";

/** 管理者を表すロールコード。契約が持つ安定コードで、表示名では判定しない。 */
const ADMIN_ROLE_CODE = "admin";

const ROLES_PATH = "/v1/users/me/roles";

/**
 * 認証済みの主体が持つ役割を、バックエンドから引く。
 *
 * @remarks
 * **役割の正本は IdP ではなくバックエンドです。** ロールは業務側のデータであり、
 * IdP が持つのは身元だけです。ID Token の claim から読むと、IdP を差し替えるたびに役割の出所が
 * 変わります。
 *
 * 役割が 1 つも無い主体は一般利用者として扱います。空配列はエラーではなく、契約がそう定めています。
 *
 * @returns 主体が持つ役割
 */
export async function fetchSessionRole(): Promise<SessionRole> {
  const wire = await getRegistrationClient().request({
    path: ROLES_PATH,
    schema: GetUsersMeRolesResponse,
  });

  return wire.roles.some((role) => role.code === ADMIN_ROLE_CODE)
    ? SESSION_ROLE.admin
    : SESSION_ROLE.user;
}
