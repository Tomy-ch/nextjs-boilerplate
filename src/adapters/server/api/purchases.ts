import "server-only";

import { cache } from "react";
import { type ZodType, z } from "zod";

import type { AppliedCoupon, CouponId } from "@/model/coupon/coupon";
import { type ProductId, toProductId } from "@/model/product/product";
import type {
  Purchase,
  PurchaseDispatchGroup,
  PurchaseHistoryEntry,
  PurchaseHistoryPage,
  PurchaseOrderLine,
} from "@/model/purchase/purchase";
import { IN_PROGRESS_PURCHASE_STATUSES, PURCHASE_STATUS } from "@/model/purchase/purchase-status";

import {
  GetPurchasesDetailResponse,
  GetPurchasesQueryParams,
  GetPurchasesResponse,
  GetPurchasesShippableResponse,
  PatchPurchasesCancelResponse,
  PatchPurchasesDeliverResponse,
  PatchPurchasesPayResponse,
  PatchPurchasesShipResponse,
  PostPurchasesResponse,
} from "../../gen/api/endpoints.zod";
import { getPurchasesDetailPathPurchaseCodeMax } from "../../gen/api/limits";
import type { PurchasesPostRequest } from "../../gen/api/model";
import { IDEMPOTENCY_KEY_HEADER } from "../http/request";
import { getUserScopedClient } from "../http/user-scoped-client";
import { toCouponDiscount } from "./coupon-discount";

const PURCHASES_PATH = "/v1/purchases";

type WirePurchases = z.infer<typeof GetPurchasesResponse>;
type WirePurchaseDetail = z.infer<typeof GetPurchasesDetailResponse>;

/**
 * 契約の履歴応答を表示用の 1 ページへ写す。
 *
 * @param wire - 契約の購入履歴応答
 * @returns 表示用の履歴の 1 ページ
 */
function toPurchaseHistoryPage(wire: WirePurchases): PurchaseHistoryPage {
  return {
    items: wire.items.map(({ code, totalAmount, status, orderedAt }) => ({
      code,
      totalAmount,
      statusCode: status.code,
      statusName: status.name,
      orderedAt: new Date(orderedAt),
    })),
    nextCursor: wire.nextCursor,
  };
}

/**
 * 契約が購入コードとして受け付ける形。利用者へ注文番号として見せている値。
 *
 * @remarks
 * **長さの上下限だけです。** 契約が置いているのがそれだけで、桁や区切りを決めているのは発番する
 * バックエンドです。ここで形を足すと、発番の仕方が変わったときに画面の側が先に読めなくなります。
 */
export const PurchaseCode = z.string().min(1).max(getPurchasesDetailPathPurchaseCodeMax);

/** 購入履歴の取得条件。契約のクエリから、商品で絞る `productId` を除いたもの。 */
export type PurchaseHistoryQuery = {
  /** 次ページの鍵。先頭ページなら省く。区間の下限ではない。 */
  readonly after?: string;
  readonly first: number;
  /** 区間の下限（この瞬時を含む）。RFC3339 の瞬時。 */
  readonly orderedAfter?: string;
  /** 区間の上限（この瞬時を含まない）。 */
  readonly orderedBefore?: string;
  /** 状態のコード。マスタ行を指す静的な番号。 */
  readonly statusCodes?: readonly number[];
  /** 他の利用者の購入も母集団に含めるか。含める指定は管理の役割を持つ主体しか通らない。 */
  readonly includeOtherUsers: boolean;
};

/** `parsePurchaseHistoryQuery` の結果。読めなかったキーは呼び出し側が画面へ出す。 */
export type PurchaseHistoryQueryParseResult =
  | { readonly ok: true; readonly query: PurchaseHistoryQuery }
  | { readonly ok: false; readonly invalidKeys: readonly string[] };

/** 数として宣言されている条件。 */
const NUMERIC_KEYS: ReadonlySet<string> = new Set(["first"]);

/** 契約が整数の並びで宣言している条件。 */
const INTEGER_ARRAY_KEYS: ReadonlySet<string> = new Set(["statusCodes"]);

/** 真偽値として宣言されている条件。 */
const BOOLEAN_KEYS: ReadonlySet<string> = new Set(["includeOtherUsers"]);

/**
 * 契約が受け付ける綴りだけを真偽値へ直す。
 *
 * @param value - URL から届いた素の値
 * @returns 読めれば真偽値、読めなければ元の文字列
 */
function toBoolean(value: string): boolean | string {
  if (value === "true") {
    return true;
  }

  if (value === "false") {
    return false;
  }

  return value;
}

/**
 * 素のクエリを、契約が受け付ける取得条件へ照合する。
 *
 * @remarks
 * **照らすのは、URL の値が契約の型と範囲に収まるかだけです。** 区間の前後関係などは契約が 400 で
 * 返す領域で、同じ判定を 2 か所に置くと片方だけが追いつかなくなります。URL の値の強制変換は
 * [adapters](../../README.md#checking-url-conditions-against-the-contract)。
 *
 * @param raw - URL 由来の検索条件
 * @returns 照らせれば取得条件、読めなければ外れたキーの一覧
 */
export function parsePurchaseHistoryQuery(
  raw: Readonly<Record<string, string | readonly string[]>>,
): PurchaseHistoryQueryParseResult {
  const typed: [string, unknown][] = [];

  for (const [key, value] of Object.entries(raw)) {
    if (INTEGER_ARRAY_KEYS.has(key)) {
      typed.push([key, [...new Set((typeof value === "string" ? [value] : value).map(Number))]]);
      continue;
    }

    if (typeof value !== "string") {
      continue;
    }

    if (BOOLEAN_KEYS.has(key)) {
      typed.push([key, toBoolean(value)]);
      continue;
    }

    typed.push([key, NUMERIC_KEYS.has(key) ? Number(value) : value]);
  }

  const parsed = GetPurchasesQueryParams.safeParse(Object.fromEntries(typed));

  if (!parsed.success) {
    return {
      ok: false,
      invalidKeys: [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))],
    };
  }

  return { ok: true, query: parsed.data };
}

/**
 * 取得条件を、クエリ文字列へ載せる形へ写す。
 *
 * @param query - 購入履歴の取得条件
 * @returns クエリ文字列に載せる検索条件
 */
function toSearchParams(
  query: PurchaseHistoryQuery,
): Record<string, string | readonly string[] | undefined> {
  return {
    after: query.after,
    first: String(query.first),
    orderedAfter: query.orderedAfter,
    orderedBefore: query.orderedBefore,
    statusCodes: query.statusCodes?.map(String),
    includeOtherUsers: String(query.includeOtherUsers),
  };
}

/**
 * 自分の購入履歴を 1 ページ取得する。
 *
 * @remarks
 * 次ページの鍵は応答の `nextCursor` に載る。**ページ送りの間は同じ区間を渡す**（条件が変わると
 * keyset の連続性が保証されず、飛ばされる購入が出る）。
 *
 * @param query - 購入履歴の取得条件
 * @returns 購入履歴の 1 ページ
 */
export const getMyPurchases = cache(
  async (query: PurchaseHistoryQuery): Promise<PurchaseHistoryPage> => {
    const wire = await getUserScopedClient().request({
      path: PURCHASES_PATH,
      searchParams: toSearchParams(query),
      schema: GetPurchasesResponse,
    });

    return toPurchaseHistoryPage(wire);
  },
);

/**
 * 契約の適用クーポンを表示用の型へ写す。
 *
 * @remarks
 * 契約の適用クーポンの値引きと対象の種別だけを写す。範囲を絞る対象の識別子は写さない（名前が
 * 届かず、表示に使えないため）。
 *
 * @returns 表示用の適用クーポン
 */
function toAppliedCoupon({
  discount,
  scope,
}: NonNullable<WirePurchaseDetail["appliedCoupon"]>): AppliedCoupon {
  return { discount: toCouponDiscount(discount), scopeKind: scope.kind };
}

/**
 * 契約の購入詳細応答を表示用の型へ写す。
 *
 * @param wire - 契約の購入詳細応答
 * @returns 表示用の購入
 */
function toPurchase(wire: WirePurchaseDetail): Purchase {
  return {
    code: wire.code,
    statusCode: wire.status.code,
    statusName: wire.status.name,
    subtotalAmount: wire.subtotalAmount,
    discountAmount: wire.discountAmount,
    appliedCoupon: wire.appliedCoupon === null ? null : toAppliedCoupon(wire.appliedCoupon),
    taxAmount: wire.taxAmount,
    shippingFee: wire.shippingFee,
    totalAmount: wire.totalAmount,
    lines: wire.details.map(({ productId, productName, quantity, unitPrice }) => ({
      productId: toProductId(productId),
      productName,
      quantity,
      unitPrice,
    })),
    orderedAt: new Date(wire.orderedAt),
  };
}

/**
 * 自分の購入を 1 件取得する。
 *
 * @remarks
 * 他人の購入も存在しない購入も、区別なく `not found` になります。契約が存在を秘匿するためで、
 * 呼び出し側が所有者を確かめる必要はありません。
 *
 * @param purchaseCode - 対象の購入コード
 * @returns 購入 1 件
 */
export const getMyPurchase = cache(async (purchaseCode: string): Promise<Purchase> => {
  const wire = await getUserScopedClient().request({
    path: `${PURCHASES_PATH}/${encodeURIComponent(purchaseCode)}`,
    schema: GetPurchasesDetailResponse,
  });

  return toPurchase(wire);
});

/** 購入の作成で、適用するクーポンを載せる項目の契約上の名前。拒否の `details` もこの名前で名指す。 */
export const PURCHASE_COUPON_FIELD = "couponId" satisfies keyof PurchasesPostRequest;

/**
 * 購入を作る。
 *
 * @remarks
 * **金額は送りません。** 単価も合計もバックエンドがその時点の価格から決めます。
 * 画面が見せていた金額を送り返せる口はなく、送れたとしても古い値になり得ます。
 *
 * 在庫が要求に足りない場合は `conflict` として返ります。カートの再評価を通っていても、確定の
 * 瞬間に足りなくなる余地は残ります。
 *
 * クーポンは 1 回の購入に 1 枚までです。使わないときは項目ごと送りません。使えないクーポン
 * （失効・使用済み・非保有・値引きが 0）は `couponId` を名指した `validation` として返ります。
 *
 * @param lines - 購入する商品と数量。1 件以上必要で、同じ商品を 2 行に分けられない
 * @param idempotencyKey - 再送を初回の結果へ畳むための鍵
 * @param couponId - 適用するクーポン。使わなければ null
 * @returns 成立した購入の購入コード
 */
export async function createPurchase(
  lines: readonly PurchaseOrderLine[],
  idempotencyKey: string,
  couponId: CouponId | null,
): Promise<string> {
  const wire = await getUserScopedClient().request({
    path: PURCHASES_PATH,
    method: "POST",
    headers: { [IDEMPOTENCY_KEY_HEADER]: idempotencyKey },
    body: {
      details: lines.map(({ productId, quantity }) => ({ productId, quantity })),
      ...(couponId === null ? {} : { couponId }),
    } satisfies PurchasesPostRequest,
    idempotent: true,
    keepsOpenOutcome: true,
    schema: PostPurchasesResponse,
  });

  return wire.code;
}

/**
 * 購入 1 件へ、状態を進める要求を送る。
 *
 * @typeParam T - 遷移応答の契約の形
 * @param purchaseCode - 対象の購入コード
 * @param action - 契約の URL に載せる遷移操作名
 * @param schema - 応答を検証する契約のスキーマ
 */
async function transition<T>(
  purchaseCode: string,
  action: string,
  schema: ZodType<T>,
): Promise<void> {
  await getUserScopedClient().request({
    path: `${PURCHASES_PATH}/${encodeURIComponent(purchaseCode)}/${action}`,
    method: "PATCH",
    schema,
  });
}

/**
 * 自分の購入をキャンセルする。
 *
 * @remarks
 * 存在の秘匿は {@link getMyPurchase} と同じです。
 *
 * @param purchaseCode - 対象の購入コード
 */
export async function cancelMyPurchase(purchaseCode: string): Promise<void> {
  await transition(purchaseCode, "cancel", PatchPurchasesCancelResponse);
}

/**
 * 自分の購入を支払い済みにする。
 *
 * @param purchaseCode - 対象の購入コード
 */
export async function payMyPurchase(purchaseCode: string): Promise<void> {
  await transition(purchaseCode, "pay", PatchPurchasesPayResponse);
}

/**
 * まとめて発送してよい購入の組を取る。
 *
 * @remarks
 * 読み出す件数は契約の既定に委ねる（ページ送りなし）。組分けと並び順は
 * [機能要件](../../../../docs/spec/route/admin/shipments/page.function.md#fetching)。
 *
 * @returns 発送可能な購入の組
 */
export async function getShippablePurchases(): Promise<readonly PurchaseDispatchGroup[]> {
  const wire = await getUserScopedClient().request({
    path: `${PURCHASES_PATH}/shippable`,
    schema: GetPurchasesShippableResponse,
  });

  return wire.groups.map(({ userId, purchases }) => ({
    userId,
    purchases: purchases.map(({ code, totalAmount, orderedAt }) => ({
      code,
      totalAmount,
      orderedAt: new Date(orderedAt),
    })),
  }));
}

/**
 * 発送済みで、まだ配達済みになっていない購入を取る。
 *
 * @remarks
 * 役割を持たない主体がこれを呼ぶと契約が 403 で返します。
 *
 * @param first - 1 度に読む件数。ページ送りを持たないため、ここが見せられる上限になる
 * @returns 発送済みで未配達の購入
 */
export const getShippedPurchases = cache(
  async (first: number): Promise<readonly PurchaseHistoryEntry[]> => {
    const wire = await getUserScopedClient().request({
      path: PURCHASES_PATH,
      searchParams: {
        first: String(first),
        includeOtherUsers: "true",
        statusCodes: String(PURCHASE_STATUS.SHIPPED),
      },
      schema: GetPurchasesResponse,
    });

    return toPurchaseHistoryPage(wire).items;
  },
);

/**
 * 指定した商品を含む、進行中の購入を取る。
 *
 * @remarks
 * 商品の廃番を拒ませている購入を辿るための口です。役割を持たない主体がこれを呼ぶと契約が 403 で
 * 返します。
 *
 * 状態は {@link IN_PROGRESS_PURCHASE_STATUSES} で絞ります。絞らずに読むと、並んだ購入と見積もりの
 * 件数が別の母集団になります。
 *
 * @param productId - 含まれている商品
 * @param first - 1 度に読む件数。ページ送りを持たないため、ここが見せられる上限になる
 * @returns 進行中の購入の 1 ページ。続きがあれば `nextCursor` が入る
 */
export async function getInProgressPurchasesOfProduct(
  productId: ProductId,
  first: number,
): Promise<PurchaseHistoryPage> {
  const wire = await getUserScopedClient().request({
    path: PURCHASES_PATH,
    searchParams: {
      first: String(first),
      includeOtherUsers: "true",
      productId,
      statusCodes: IN_PROGRESS_PURCHASE_STATUSES.map(String),
    },
    schema: GetPurchasesResponse,
  });

  return toPurchaseHistoryPage(wire);
}

/**
 * 購入 1 件を配達済みにする。
 *
 * @param purchaseCode - 対象の購入コード
 */
export async function deliverPurchase(purchaseCode: string): Promise<void> {
  await transition(purchaseCode, "deliver", PatchPurchasesDeliverResponse);
}

/**
 * 購入 1 件を発送済みにする。
 *
 * @param purchaseCode - 対象の購入コード
 */
export async function shipPurchase(purchaseCode: string): Promise<void> {
  await transition(purchaseCode, "ship", PatchPurchasesShipResponse);
}
