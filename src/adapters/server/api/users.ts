import "server-only";

import { cache } from "react";
import type { z } from "zod";

import { createAppError } from "@/errors/app-error";
import { ErrorKind } from "@/errors/error-kind";
import { getLogger, reportQuietly } from "@/logging/logging.server";
import type { OffsetPage } from "@/model/pagination";
import type { RegistrationStatus } from "@/model/user/registration";
import type { ManagedUser, PurchaseSummary, UserId, UserProfile } from "@/model/user/user";
import { toUserId } from "@/model/user/user";

import {
  DeleteUsersDetailResponse,
  GetUsersDetailResponse,
  GetUsersMePurchasesSummaryResponse,
  GetUsersMeResponse,
  GetUsersQueryParams,
  GetUsersResponse,
  getUsersQueryPageMax,
  PostUsersResponse,
  PutUsersDetailResponse,
} from "../../gen/api/endpoints.zod";
import type { UserPutRequest, UsersPostRequest } from "../../gen/api/model";
import {
  browserAttemptContext,
  signOut,
  verifyRegistrationSession,
  verifySession,
} from "../auth/session";
import { IDEMPOTENCY_KEY_HEADER } from "../http/request";
import { getRegistrationClient, getUserScopedClient } from "../http/user-scoped-client";
import { taintObjectReference } from "../taint/taint";
import { readRegistrationStatus } from "./registration-status";

type WireUser = z.infer<typeof GetUsersMeResponse>;

/**
 * 自分の情報を契約の形のまま取る。
 *
 * @remarks
 * 外へは出しません。`id` を含むためで、更新と退会が対象を指すのに使う内部の識別子です
 * （[adapters](../../README.md)）。
 *
 * @returns 契約の形のままの自分の情報
 */
const getMyUser = cache(async (): Promise<WireUser> => {
  return getUserScopedClient().request({ path: "/v1/users/me", schema: GetUsersMeResponse });
});

/**
 * 契約の応答を表示用の型へ写す。
 *
 * @param wire - 契約の利用者応答
 * @returns 表示用のプロフィール
 */
function toUserProfile(wire: WireUser): UserProfile {
  return {
    firstName: wire.firstName,
    lastName: wire.lastName,
    email: wire.email,
    phone: wire.phone,
    postalCode: wire.postalCode,
    prefecture: wire.prefecture,
    city: wire.city,
    street: wire.street,
    building: wire.building ?? null,
  };
}

/**
 * 自分のプロフィールを取得する。
 *
 * @returns 自分のプロフィール
 */
export async function getMyProfile(): Promise<UserProfile> {
  const profile = toUserProfile(await getMyUser());

  taintObjectReference(
    "主体の詳細には連絡先が含まれます。Client Component へ渡すのは画面が使う項目だけにしてください",
    profile,
  );

  return profile;
}

/**
 * いま操作している主体が、利用者として登録済みかを調べる。
 *
 * @remarks
 * **session の読み取りをこの境界の内側に留めるための口です。** 確定認可は `adapters/server` が
 * 持ち、身元とトークンは外の層へ出しません。画面側が要るのは「入れるか、どちらの理由で入れないか」
 * だけなので、それだけを返します。
 *
 * @returns 通常のセッションを維持できる登録済みの主体か、再認証が必要な主体か
 */
export async function findRegistration(): Promise<RegistrationStatus> {
  const pending = await verifyRegistrationSession();
  if (pending === null && (await verifySession()) === null) {
    return "unauthenticated";
  }

  const status =
    pending === null
      ? await readRegistrationStatus(getUserScopedClient())
      : await fetchPendingRegistrationStatus();

  if (status === "unavailable") {
    throw createAppError(ErrorKind.PERMISSION_DENIED);
  }

  if (pending !== null) {
    return status === "registered" ? "ready" : "unregistered";
  }

  return status === "registered" ? "registered" : "unauthenticated";
}

/**
 * 自分の購入の集計を取得する。
 *
 * @remarks
 * ステータスは ID と名称が解決済みで届くため、名称を引き直しません。
 *
 * @returns 自分の購入の集計
 */
export const getMyPurchaseSummary = cache(async (): Promise<PurchaseSummary> => {
  const wire = await getUserScopedClient().request({
    path: "/v1/users/me/purchases/summary",
    schema: GetUsersMePurchasesSummaryResponse,
  });

  return {
    totalCount: wire.totalCount,
    totalAmount: wire.totalAmount,
    breakdown: wire.statusBreakdown.map(({ status, count, totalAmount }) => ({
      statusId: status.id,
      statusName: status.name,
      count,
      totalAmount,
    })),
  };
});

/**
 * 認証済みの主体を利用者として登録する。
 *
 * @remarks
 * 認証と利用者の登録は別物。この系に利用者の記録を初めて作る口で、以後 `/v1/users/me` が
 * 引けるようになる。
 *
 * @param profile - 登録する内容
 * @param idempotencyKey - 再送を初回の結果へ畳むための鍵
 */
export async function registerUser(profile: UserProfile, idempotencyKey: string): Promise<void> {
  await getRegistrationClient().request({
    path: "/v1/users",
    method: "POST",
    headers: { [IDEMPOTENCY_KEY_HEADER]: idempotencyKey },
    idempotent: true,
    body: {
      firstName: profile.firstName,
      lastName: profile.lastName,
      email: profile.email,
      phone: profile.phone,
      postalCode: profile.postalCode,
      prefecture: profile.prefecture,
      city: profile.city,
      street: profile.street,
      building: profile.building,
    } satisfies UsersPostRequest,
    schema: PostUsersResponse,
  });
}

/**
 * 現在の登録用セッションに対応する試行の登録状態を確認する。
 * @param attempt - フォームを開いたときに割り当てた登録試行
 * @returns 登録可能または登録済みの状態
 */
export async function findRegistrationForAttempt(attempt: string) {
  const pending = await verifyRegistrationSession();
  if (pending === null || pending.attempt !== attempt) {
    throw createAppError(ErrorKind.UNAUTHENTICATED);
  }
  const status = await fetchPendingRegistrationStatus();
  if (status === "unavailable") {
    throw createAppError(ErrorKind.PERMISSION_DENIED);
  }
  return status;
}

/**
 * 登録用セッションの資格情報で本人の登録状態を照会する。
 * @returns バックエンドが返した登録状態
 */
export function fetchPendingRegistrationStatus() {
  return readRegistrationStatus(getRegistrationClient());
}

/**
 * 自分のプロフィールを更新する。
 *
 * @param profile - 更新後のプロフィール内容
 * @returns 更新後のプロフィール
 */
export async function updateMyProfile(profile: UserProfile): Promise<UserProfile> {
  const { id } = await getMyUser();

  const wire = await getUserScopedClient().request({
    path: `/v1/users/${id}`,
    method: "PUT",
    body: {
      firstName: profile.firstName,
      lastName: profile.lastName,
      email: profile.email,
      phone: profile.phone,
      postalCode: profile.postalCode,
      prefecture: profile.prefecture,
      city: profile.city,
      street: profile.street,
      building: profile.building,
    } satisfies UserPutRequest,
    schema: PutUsersDetailResponse,
  });

  const updated = toUserProfile(wire);

  taintObjectReference(
    "主体の詳細には連絡先が含まれます。Client Component へ渡すのは画面が使う項目だけにしてください",
    updated,
  );

  return updated;
}

/**
 * 退会し、続けて session を終わらせる。
 *
 * @remarks
 * 進行中の購入が残っていると契約は `409` を返します。呼び出し側はその分類を受けて、退会が
 * 成立しなかったことを伝えます。
 *
 * session の破棄をここに含めるのは、退会が成立した時点で手元の cookie が「消えた利用者を
 * 指す session」になるためです。残すと、無効になった身元のまま画面を回れます。
 *
 * IdP 側の終了は {@link signOut} の返した先へ利用者を送って初めて済む。
 *
 * 送り先を組み立てられなくても退会は成立として返します。cookie の破棄は先に必ず済んでおり、
 * 利用者から見た結果は変わりません。IdP に session が残ったことは運用が拾えるよう記録します。
 *
 * @returns 退会後に利用者を送り出す先。IdP が口を持たないとき、引けなかったとき null
 */
export async function withdrawMe(): Promise<string | null> {
  const generation = (await browserAttemptContext())?.generation;
  const { id } = await getMyUser();

  await getUserScopedClient().request({
    path: `/v1/users/${id}`,
    method: "DELETE",
    schema: DeleteUsersDetailResponse,
  });

  try {
    return generation === undefined ? await signOut() : await signOut(generation);
  } catch (cause) {
    reportQuietly(() =>
      getLogger().warn("退会後の IdP session 終了に失敗しました", { cause: String(cause) }),
    );

    return null;
  }
}

/**
 * 契約が受け付けるページ番号の上限。
 *
 * @remarks
 * 生成物の宣言をそのまま公開します。呼び出し側は URL から来た番号をこれに収めてから渡します
 * —— 収めずに送ると、契約の検証で弾かれて一覧の代わりにエラーの面が出ます。
 */
export const MANAGED_USER_PAGE_MAX: number = getUsersQueryPageMax;

/** 一覧を絞り込む条件。 */
export type ManagedUserQuery = {
  /** 1 から数えるページ番号。 */
  readonly page: number;
  /** 1 ページあたりの件数。 */
  readonly perPage: number;
  /** 有効な利用者だけ / 退会済みだけ。省くと退会済みを含む全件。 */
  readonly active?: boolean;
};

/**
 * 契約の応答 1 件を、一覧が並べる形へ写す。
 *
 * @param wire - 契約の利用者応答 1 件
 * @returns 一覧向けの利用者
 */
function toManagedUser(
  wire: z.infer<typeof GetUsersResponse>["users"][number] | z.infer<typeof GetUsersDetailResponse>,
): ManagedUser {
  return {
    id: toUserId(wire.id),
    firstName: wire.firstName,
    lastName: wire.lastName,
    email: wire.email,
    phone: wire.phone,
    deletedAt: wire.deletedAt,
  };
}

/**
 * 利用者を一覧で取得する。
 *
 * @remarks
 * **offset 方式です**。契約が位置と全件数を返すため、任意のページへ跳べます。
 *
 * admin の役割を要する。役割の判定は呼び出し側の手前で済んでおり、ここでは行わない。
 *
 * @param query - 一覧を絞り込む条件
 * @returns 利用者一覧の 1 ページ
 */
export const getManagedUserPage = cache(
  async (query: ManagedUserQuery): Promise<OffsetPage<ManagedUser>> => {
    const params = GetUsersQueryParams.parse({
      page: query.page,
      perPage: query.perPage,
      ...(query.active === undefined ? {} : { active: query.active }),
    });

    const wire = await getUserScopedClient().request({
      path: "/v1/users",
      searchParams: {
        active: params.active?.toString(),
        page: params.page.toString(),
        perPage: params.perPage.toString(),
      },
      schema: GetUsersResponse,
    });

    const items = wire.users.map(toManagedUser);

    for (const item of items) {
      taintObjectReference(
        "利用者には連絡先が含まれます。Client Component へ渡すのは画面が使う項目だけにしてください",
        item,
      );
    }

    return {
      items,
      total: wire.total,
      perPage: wire.limit,
      offset: wire.offset,
    };
  },
);

/**
 * 利用者を 1 件取得する。
 *
 * @remarks
 * 退会済みも返ります。退会しているかは `deletedAt` で判ります。admin の役割を要します。
 *
 * @param id - 取得する利用者
 * @returns 一覧と同じ項目の利用者
 */
export const getManagedUser = cache(async (id: UserId): Promise<ManagedUser> => {
  const wire = await getUserScopedClient().request({
    path: `/v1/users/${encodeURIComponent(id)}`,
    schema: GetUsersDetailResponse,
  });

  const user = toManagedUser(wire);

  taintObjectReference(
    "利用者には連絡先が含まれます。Client Component へ渡すのは画面が使う項目だけにしてください",
    user,
  );

  return user;
});

/**
 * 利用者を 1 件退会させる。
 *
 * @remarks
 * {@link withdrawMe} と別の口にしています。あちらは自分を退会させたあと手元の session を畳み
 * ますが、こちらは他人が対象なので、操作した側の session は残ったままでなければなりません。
 *
 * `409` の事情は {@link withdrawMe} と同じ（進行中の購入が残るとき）。退会に伴う後始末はイベントを
 * 受ける側で結果整合に行われるため、成功が返った時点では終わっていない。
 *
 * @param id - 退会させる利用者
 */
export async function withdrawUser(id: UserId): Promise<void> {
  await getUserScopedClient().request({
    path: `/v1/users/${encodeURIComponent(id)}`,
    method: "DELETE",
    schema: DeleteUsersDetailResponse,
  });
}
