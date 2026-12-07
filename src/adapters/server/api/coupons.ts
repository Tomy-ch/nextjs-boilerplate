import "server-only";

import { cache } from "react";
import type { z } from "zod";

import { getLogger, reportQuietly } from "@/logging/logging.server";
import { type CartCoupon, type HeldCoupon, toCouponId } from "@/model/coupon/coupon";
import type { CouponBulkIssueDraft, CouponBulkIssueResult } from "@/model/coupon/coupon-bulk-issue";
import type { CouponIssueDraft } from "@/model/coupon/coupon-issue-draft";
import type { UserId } from "@/model/user/user";

import {
  GetCartsMeCouponsResponse,
  GetUsersMeCouponsResponse,
  PostCouponsBulkIssueResponse,
  PostCouponsResponse,
} from "../../gen/api/endpoints.zod";
import type { CouponBulkIssuePostRequest, CouponsPostRequest } from "../../gen/api/model";
import { IDEMPOTENCY_KEY_HEADER } from "../http/request";
import { getUserScopedClient } from "../http/user-scoped-client";
import { toCouponDiscount, toCouponDiscountInput } from "./coupon-discount";
import { toCouponScopeInput } from "./coupon-scope";

type WireHeldCoupon = z.infer<typeof GetUsersMeCouponsResponse>["coupons"][number];

/**
 * 契約の保有クーポンを表示用の型へ写す。
 *
 * @remarks
 * 範囲を絞る対象の識別子と発行日時は写しません。前者は名前が届かず表示に使えず、後者は並びが
 * 応答の順序で既に表れているためです。
 *
 * @param wire - 契約の保有クーポン
 * @returns 表示用の保有クーポン
 */
function toHeldCoupon(wire: WireHeldCoupon): HeldCoupon {
  return {
    id: toCouponId(wire.id),
    discount: toCouponDiscount(wire.discount),
    scopeKind: wire.scope.kind,
    minPurchaseAmount: wire.minPurchaseAmount,
    usableFrom: wire.usableFrom === null ? null : new Date(wire.usableFrom),
    expiresAt: new Date(wire.expiresAt),
    usedAt: wire.usedAt === null ? null : new Date(wire.usedAt),
  };
}

/**
 * 自分の保有クーポンを取得する。
 *
 * @remarks
 * **使用済み・失効済みも並びます。** 契約が返すのは「使えるもの」ではなく「持っているもの」です。
 * 発行日時の新しい順で、ページングはありません。1 枚も無ければ空配列です。
 *
 * @returns 自分の保有クーポン。応答の順序のまま
 */
export const getMyCoupons = cache(async (): Promise<readonly HeldCoupon[]> => {
  const wire = await getUserScopedClient().request({
    path: "/v1/users/me/coupons",
    schema: GetUsersMeCouponsResponse,
  });

  return wire.coupons.map(toHeldCoupon);
});

/**
 * いまのカートに対して使えるクーポンと、それぞれを適用した場合の値引き額を取得する。
 *
 * @remarks
 * **使えるかどうかと値引き額は、ここでもその先でも判定しません。** どのクーポンがどの明細に
 * 効いていくら引かれるかはバックエンドが決め、この口はその結果を並びのまま返します。
 *
 * カートを持たない場合も、使えるクーポンが 1 枚も無い場合も、空配列が返ります。
 *
 * 通信の失敗は投げます。**画面が使う口はこちらではなく {@link readMyCartCoupons}** です。
 *
 * @returns 使えるクーポンと値引き額。契約が返した順
 */
export const getMyCartCoupons = cache(async (): Promise<readonly CartCoupon[]> => {
  const wire = await getUserScopedClient().request({
    path: "/v1/carts/me/coupons",
    schema: GetCartsMeCouponsResponse,
  });

  return wire.coupons.map(({ coupon, discountAmount }) => ({
    id: toCouponId(coupon.id),
    discount: toCouponDiscount(coupon.discount),
    scopeKind: coupon.scope.kind,
    discountAmount,
    expiresAt: new Date(coupon.expiresAt),
  }));
});

/**
 * いまのカートに対して使えるクーポンを読む。読めなくても投げない。
 *
 * @remarks
 * **候補が読めなくても購入は確定できます。** クーポンは購入の必須要素ではなく、投げると候補の
 * 取得が落ちているあいだ購入確認そのものが開けなくなります。
 *
 * 読めなかったことは `null` で、使えるクーポンが無いことは空配列で返します。失敗した事実は
 * 記録に残します。
 *
 * @returns 使えるクーポンと値引き額。読めなければ null
 */
export async function readMyCartCoupons(): Promise<readonly CartCoupon[] | null> {
  try {
    return await getMyCartCoupons();
  } catch (cause) {
    reportQuietly(() =>
      getLogger().warn("使えるクーポンを読めませんでした", { cause: String(cause) }),
    );

    return null;
  }
}

/**
 * 利用者 1 人にクーポンを 1 枚発行する。
 *
 * @remarks
 * **発行は取り消せず、冪等キーが再送を初回の結果へ畳みます。** 別のキーで送れば別の発行に
 * なります。キーを作るのは画面で、結果が定まるまで同じキーで送り直します。
 *
 * 応答は写しません。発行した直後の画面が見せるのは、送った内容の復唱です。
 *
 * @param recipient - 発行先の利用者。退会していない人に限られる
 * @param draft - 発行する内容
 * @param idempotencyKey - 再送を初回の結果へ畳むための鍵
 */
export async function issueCoupon(
  recipient: UserId,
  draft: CouponIssueDraft,
  idempotencyKey: string,
): Promise<void> {
  await getUserScopedClient().request({
    path: "/v1/coupons",
    method: "POST",
    headers: { [IDEMPOTENCY_KEY_HEADER]: idempotencyKey },
    body: {
      userId: recipient,
      discount: toCouponDiscountInput(draft.discount),
      scope: toCouponScopeInput(draft.scope),
      minPurchaseAmount: draft.minPurchaseAmount,
      usableFrom: draft.usableFrom === null ? null : draft.usableFrom.toISOString(),
      expiresAt: draft.expiresAt.toISOString(),
    } satisfies CouponsPostRequest,
    idempotent: true,
    schema: PostCouponsResponse,
  });
}

/** 全利用者への一括発行を送信し、backend が確定した件数と日時を返す。
 * @param draft - 共通して発行するクーポンの条件
 * @param idempotencyKey - 同じ発行の再送を識別するキー
 * @returns 発行日時、期限、受給者数と発行枚数
 */
export async function bulkIssueCoupons(
  draft: CouponBulkIssueDraft,
  idempotencyKey: string,
): Promise<CouponBulkIssueResult> {
  const wire = await getUserScopedClient().request({
    path: "/v1/coupons/bulk-issue",
    method: "POST",
    headers: { [IDEMPOTENCY_KEY_HEADER]: idempotencyKey },
    body: {
      discount: toCouponDiscountInput(draft.discount),
      scope: toCouponScopeInput(draft.scope),
      expiresAt: draft.expiresAt.toISOString(),
    } satisfies CouponBulkIssuePostRequest,
    idempotent: true,
    schema: PostCouponsBulkIssueResponse,
  });

  return {
    issuedAt: wire.issuedAt,
    expiresAt: wire.expiresAt,
    recipientCount: wire.recipientCount,
    issuedCouponCount: wire.issuedCouponCount,
  };
}
