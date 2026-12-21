import "server-only";

import { cache } from "react";
import type { z } from "zod";

import type { CursorPage } from "@/model/pagination";
import type {
  Product,
  ProductDiscontinueConditions,
  ProductDiscontinueImpact,
  ProductDiscontinueResult,
  ProductDraft,
  ProductEdit,
  ProductId,
  ProductImageDraft,
  ProductListItem,
  ProductPage,
  ProductRankingEntry,
} from "@/model/product/product";
import { toProductCategoryId, toProductId, toProductStatusId } from "@/model/product/product";
import { type TimeWindow, WHOLE_TIME } from "@/model/time-window";
import {
  GetProductsCountResponse,
  GetProductsDetailResponse,
  GetProductsDiscontinueImpactResponse,
  GetProductsQueryParams,
  GetProductsRankingQuantityResponse,
  GetProductsResponse,
  getProductsQueryCategoryCodesMax,
  PatchProductsDetailResponse,
  PatchProductsStockResponse,
  PostProductsDiscontinueResponse,
  PostProductsImagesResponse,
  PostProductsResponse,
} from "../../gen/api/endpoints.zod";
import type {
  ProductDiscontinuePostRequest,
  ProductPatchRequest,
  ProductStockPatchRequest,
  ProductsPostRequest,
} from "../../gen/api/model";
import { getPublicClient } from "../http/public-client";
import { IDEMPOTENCY_KEY_HEADER } from "../http/request";
import { getUserScopedClient } from "../http/user-scoped-client";
import { resolveMediaUrl } from "../media/media-url";

type WireProductQuery = z.infer<typeof GetProductsQueryParams>;

/** 契約が受け付ける並び順。 */
export const PRODUCT_SORT = {
  /** 公開日時の降順。契約の既定値。 */
  NEWEST: "-publishedAt",
  /** 公開日時の昇順。 */
  OLDEST: "publishedAt",
} as const satisfies Readonly<Record<string, WireProductQuery["sort"]>>;

/** 一覧の並び順として指定できる値。 */
type ProductSort = (typeof PRODUCT_SORT)[keyof typeof PRODUCT_SORT];

/**
 * 一度に指定できる分類の数。
 *
 * @remarks
 * 契約の宣言をそのまま持ち出しています。画面が上限を書き写すと、契約が動いたときにそこだけ
 * 古い数のまま利用者を止めます。契約は重複を許さないため、これは種類の数の上限です。
 */
export const PRODUCT_CATEGORY_LIMIT: number = getProductsQueryCategoryCodesMax;

/** この面が受け付ける取得条件のスキーマ。 */
const ProductQueryParams = GetProductsQueryParams.omit({ categoryId: true, statusId: true });

/** 商品一覧の取得条件。契約のクエリから、非推奨の `categoryId` / `statusId` を除いたもの。 */
export type ProductQuery = {
  after?: string;
  first?: number;
  /** 分類のコード。マスタ行を指す静的な番号で、UUID ではない。 */
  categoryCodes?: readonly number[];
  /** 状態のコード。分類と同じくマスタ行を指す静的な番号。 */
  statusCodes?: readonly number[];
  keyword?: string;
  /** 最低価格。契約が decimal 文字列で受けるため、数値へ直さず持ち回る。 */
  minPrice?: string;
  /** 最高価格。 */
  maxPrice?: string;
  /** 最低在庫数。 */
  minQuantity?: number;
  /** 最高在庫数。 */
  maxQuantity?: number;
  sort?: ProductSort;
  /** 未公開の商品も母集団に含めるか。省略すると公開済みだけ。 */
  includeUnpublished?: boolean;
  /** 廃番かどうかで絞る。`true` で廃番だけ、`false` で廃番でないものだけ。省略すると絞らない。 */
  discontinued?: boolean;
};

/**
 * URL 由来の検索条件。
 *
 * @remarks
 * 1 つのキーに複数の値が並ぶことを許します。分類のように複数選べる条件は、区切り文字で連結
 * した 1 つの値ではなく同じキーの繰り返しで表すためです。
 */
export type RawProductQuery = Readonly<Record<string, string | readonly string[]>>;

/** 契約が整数で宣言しているキー。 */
const INTEGER_KEYS: ReadonlySet<string> = new Set(["first", "minQuantity", "maxQuantity"]);

/** 契約が整数の並びで宣言しているキー。 */
const INTEGER_ARRAY_KEYS: ReadonlySet<string> = new Set(["categoryCodes", "statusCodes"]);

/** 契約が真偽値で宣言しているキー。 */
const BOOLEAN_KEYS: ReadonlySet<string> = new Set(["includeUnpublished", "discontinued"]);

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
 * 素の値を、契約が宣言した型へ直す。
 *
 * @param raw - URL から届いた素の検索条件
 * @returns 契約の型に沿って直した値の組
 */
function toTypedQuery(raw: RawProductQuery): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(raw).map(([key, value]) => [key, toTypedValue(key, value)]),
  );
}

/**
 * 1 つのキーの素の値を、契約が宣言した型へ直す。
 *
 * @param key - 検索条件のキー名
 * @param value - URL から届いた素の値
 * @returns 契約の型に沿って直した値
 */
function toTypedValue(key: string, value: string | readonly string[]): unknown {
  if (INTEGER_ARRAY_KEYS.has(key)) {
    return [...new Set((typeof value === "string" ? [value] : value).map(Number))];
  }

  if (typeof value !== "string") {
    return value;
  }

  if (BOOLEAN_KEYS.has(key)) {
    return toBoolean(value);
  }

  return INTEGER_KEYS.has(key) ? Number(value) : value;
}

/** URL の検索条件を契約に照らした結果。 */
export type ProductQueryParseResult =
  | { readonly ok: true; readonly query: ProductQuery }
  /** 契約を外れた条件のキー。表示に使えるよう、検証ライブラリの型ではなく素の名前で返す。 */
  | { readonly ok: false; readonly invalidKeys: readonly string[] };

/**
 * URL の検索条件を、契約に照らして取得条件へ写す。
 *
 * @remarks
 * 未指定のキーは契約の既定値で埋まる。URL の値の強制変換は
 * [adapters](../../README.md#checking-url-conditions-against-the-contract)。
 *
 * @param raw - URL 由来の検索条件
 * @returns 照らせれば取得条件、読めなければ外れたキーの一覧
 */
export function parseProductQuery(raw: RawProductQuery): ProductQueryParseResult {
  const parsed = ProductQueryParams.safeParse(toTypedQuery(raw));

  if (!parsed.success) {
    return {
      ok: false,
      invalidKeys: [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))],
    };
  }

  return { ok: true, query: parsed.data };
}

type WireProductPage = z.infer<typeof GetProductsResponse>;
type WireProduct = WireProductPage["products"][number];

/**
 * 一致する対象を決める条件だけを、クエリ文字列の形へ写す。
 *
 * @param query - 商品一覧の取得条件
 * @returns 一致する対象を決める条件だけを載せたクエリ文字列
 */
function toFilterParams(
  query: ProductQuery,
): Record<string, string | readonly string[] | undefined> {
  return {
    categoryCodes: query.categoryCodes?.map(String),
    statusCodes: query.statusCodes?.map(String),
    keyword: query.keyword,
    minPrice: query.minPrice,
    maxPrice: query.maxPrice,
    minQuantity: query.minQuantity?.toString(),
    maxQuantity: query.maxQuantity?.toString(),
    includeUnpublished: query.includeUnpublished?.toString(),
    discontinued: query.discontinued?.toString(),
  };
}

/**
 * 契約の商品を表示用の型へ写す。
 *
 * @param wire - 契約の商品応答
 * @returns 表示用の商品
 */
export function toProduct(wire: WireProduct): Product {
  return {
    id: toProductId(wire.id),
    name: wire.name,
    description: wire.description,
    price: wire.price,
    quantity: wire.quantity,
    stockWarningThreshold: wire.stockWarningThreshold,
    status: { id: toProductStatusId(wire.status.id), name: wire.status.name },
    category: { id: toProductCategoryId(wire.category.id), name: wire.category.name },
    publishedAt: wire.publishedAt === null ? null : new Date(wire.publishedAt),
    discontinuedAt: wire.discontinuedAt === null ? null : new Date(wire.discontinuedAt),
    // 契約が displaySort 昇順で返すため、受け取った順序がそのまま表示の順序になる。
    imagePaths: wire.images.map((image) => image.imagePath),
    version: wire.version,
  };
}

/**
 * 契約の 1 ページを表示用の型へ写す。
 *
 * @param wire - 契約の商品一覧応答
 * @returns 表示用の 1 ページ
 */
export function toProductPage(wire: WireProductPage): ProductPage {
  return {
    items: wire.products.map(toProduct),
    nextCursor: wire.nextCursor,
  };
}

/**
 * 商品一覧を取得する。
 *
 * @param query - 商品一覧の取得条件
 * @defaultValue query = {}
 * @returns 商品一覧の 1 ページ
 */
export const getProducts = cache(async (query: ProductQuery = {}): Promise<ProductPage> => {
  const page = await getUserScopedClient().request({
    path: "/v1/products",
    allowAnonymous: true,
    searchParams: {
      ...toFilterParams(query),
      after: query.after,
      first: query.first?.toString(),
      sort: query.sort,
    },
    schema: GetProductsResponse,
  });

  return toProductPage(page);
});

/**
 * 商品を一覧の表示データへ写す。
 *
 * @remarks
 * 画像 URL の解決をここで済ませるのは、配信元が設定から来るためです。設定を読めるのは
 * `adapters` までで、画面側は解決済みの URL しか受け取りません。
 *
 * @param product - 表示用の商品
 * @returns 一覧向けに絞った表示データ
 */
function toProductListItem(product: Product): ProductListItem {
  return {
    id: product.id,
    name: product.name,
    price: product.price,
    quantity: product.quantity,
    categoryName: product.category.name,
    statusName: product.status.name,
    // 一覧は 1 件を 1 枚で表すため先頭を採る。どれを代表とするかは契約の順序が決めている。
    imageUrl: resolveMediaUrl(product.imagePaths[0] ?? null),
  };
}

/**
 * 商品一覧を、表示に必要なものだけへ絞った 1 ページとして取得する。
 *
 * @remarks
 * 増分取得が同じ形を JSON で受け取るため、`Date` や省略可能な値を含まない形へここで落とします。
 * 初回ページと増分ページで形が違うと、積み上げた一覧の途中から表示が壊れます。
 *
 * @param query - 商品一覧の取得条件
 * @defaultValue query = {}
 * @returns 表示に必要なものだけへ絞った 1 ページ
 */
export async function getProductListPage(
  query: ProductQuery = {},
): Promise<CursorPage<ProductListItem>> {
  const page = await getProducts(query);

  return { items: page.items.map(toProductListItem), nextCursor: page.nextCursor };
}

/**
 * 条件に一致する商品の総数を取得する。
 *
 * @remarks
 * cursor ページネーションは総数を持たないため、一覧の応答からは取り出せません。
 * 総数はこの取得口だけが返します。
 *
 * @param query - 商品一覧の取得条件
 * @defaultValue query = {}
 * @returns 条件に一致する商品の総数
 */
export const getProductCount = cache(async (query: ProductQuery = {}): Promise<number> => {
  const { count } = await getUserScopedClient().request({
    path: "/v1/products/count",
    allowAnonymous: true,
    searchParams: toFilterParams(query),
    schema: GetProductsCountResponse,
  });

  return count;
});

/** 売れ筋ランキングの取得条件。 */
export type ProductRankingQuery = {
  /** 集計対象の区間。省略すると全期間。 */
  readonly window?: TimeWindow;
  /** 取得する上位の件数。省略すると契約の既定（上位 10 件）。 */
  readonly limit?: number;
};

/**
 * 売れ筋ランキングを取得する。
 *
 * @remarks
 * **数量の軸です。** 契約は数量順と金額順を別の口に分けており、こちらが返すのは販売数量の降順
 * です。
 *
 * @returns 売れ筋ランキング
 */
export const getProductRanking = cache(
  async ({
    window = WHOLE_TIME,
    limit,
  }: ProductRankingQuery = {}): Promise<readonly ProductRankingEntry[]> => {
    const response = await getPublicClient().request({
      path: "/v1/products/ranking/quantity",
      searchParams: {
        orderedAfter: window.after,
        orderedBefore: window.before,
        limit: limit?.toString(),
      },
      schema: GetProductsRankingQuantityResponse,
    });

    return response.rankings.map((entry) => ({
      productId: toProductId(entry.productId),
      name: entry.name,
      price: entry.price,
      soldQuantity: entry.soldQuantity,
    }));
  },
);

/**
 * 商品 1 件を取得する。
 *
 * @remarks
 * 存在しない ID は wrapper が `not-found` へ正規化するため、ここでは分岐を持たない。
 *
 * @param id - 対象の商品
 * @returns 商品 1 件
 */
export const getProduct = cache(async (id: ProductId): Promise<Product> => {
  const product = await getUserScopedClient().request({
    path: `/v1/products/${encodeURIComponent(id)}`,
    allowAnonymous: true,
    schema: GetProductsDetailResponse,
  });

  return toProduct(product);
});

/**
 * 未公開の商品も含めて、商品 1 件を取得する。
 *
 * @remarks
 * **管理の役割を持つ主体しか通りません。** 契約の既定の母集団は公開済みだけで、未公開と廃番の
 * 商品は {@link getProduct} では not-found になります。管理の画面が扱うのはその両方なので、
 * 含める指定を添えて読みます。
 *
 * {@link getProduct} と別の口にしているのは、`cache()` が引数の同一性でまとめるため。指定を
 * 引数にすると、同じ描画内の取得が 1 回にまとまらない。
 *
 * @param id - 対象の商品
 * @returns 商品 1 件
 */
export const getProductIncludingUnpublished = cache(async (id: ProductId): Promise<Product> => {
  const product = await getUserScopedClient().request({
    path: `/v1/products/${encodeURIComponent(id)}`,
    searchParams: { includeUnpublished: "true" },
    schema: GetProductsDetailResponse,
  });

  return toProduct(product);
});

/**
 * 商品を廃番にしたときの影響を、実行する前に見積もる。
 *
 * @param id - 対象の商品
 * @returns 影響の見積もり
 */
export async function getProductDiscontinueImpact(
  id: ProductId,
): Promise<ProductDiscontinueImpact> {
  const impact = await getUserScopedClient().request({
    path: `/v1/products/${encodeURIComponent(id)}/discontinue-impact`,
    schema: GetProductsDiscontinueImpactResponse,
  });

  return {
    affectedCartCount: impact.affectedCartCount,
    affectedUserCount: impact.affectedUserCount,
    inProgressPurchaseCount: impact.inProgressPurchaseCount,
  };
}

/**
 * 商品を廃番にし、代替クーポンを発行する。
 *
 * @remarks
 * **取り消せません。** 進行中の購入が残る商品は wrapper が `conflict` へ正規化する。版を添えない
 * ので、この口の `conflict` が版の食い違いを指すことはない。
 *
 * @param id - 対象の商品
 * @param conditions - 発行する代替クーポンの条件
 * @param idempotencyKey - 再送を初回の結果へ畳むための鍵
 * @returns 実行の結果
 */
export async function discontinueProduct(
  id: ProductId,
  conditions: ProductDiscontinueConditions,
  idempotencyKey: string,
): Promise<ProductDiscontinueResult> {
  const result = await getUserScopedClient().request({
    path: `/v1/products/${encodeURIComponent(id)}/discontinue`,
    method: "POST",
    headers: { [IDEMPOTENCY_KEY_HEADER]: idempotencyKey },
    body: {
      couponDiscountRate: conditions.couponDiscountRate,
      couponValidityDays: conditions.couponValidityDays,
    } satisfies ProductDiscontinuePostRequest,
    idempotent: true,
    schema: PostProductsDiscontinueResponse,
  });

  return {
    discontinuedAt: result.discontinuedAt,
    affectedCartCount: result.affectedCartCount,
    affectedUserCount: result.affectedUserCount,
    issuedCouponCount: result.issuedCouponCount,
  };
}

/**
 * 画像 1 件を契約の形へ写す。
 *
 * @param image - 表示用の画像下書き
 * @returns 契約が受け付ける画像の形
 */
function toWireImage(image: ProductImageDraft) {
  return { imagePath: image.imagePath, displaySort: image.displaySort };
}

/**
 * 公開日時を契約の形へ写す。未公開は null のまま送る。
 *
 * @param publishedAt - 表示用の公開日時
 * @returns 契約が受け付ける ISO 8601 文字列。未公開なら null
 */
function toWirePublishedAt(publishedAt: Date | null): string | null {
  return publishedAt === null ? null : publishedAt.toISOString();
}

/**
 * 画像を 1 件アップロードし、保存されたオブジェクトキーを返す。
 *
 * @remarks
 * 受け口が multipart しか持たないため、この経路を通します。**再送しません** —— 同じ本文を
 * 二度送れば別のキーで二重に保存され、片方が誰からも参照されないまま残ります。
 *
 * 返るのはオブジェクトキーだけで、表示 URL への解決は {@link resolveMediaUrl} が持つ。
 *
 * @param image - アップロードする画像
 * @returns 保存されたオブジェクトキー
 */
export async function uploadProductImage(image: File): Promise<string> {
  const body = new FormData();
  body.append("image", image);

  const { imagePath } = await getUserScopedClient().request({
    path: "/v1/products/images",
    method: "POST",
    multipart: body,
    schema: PostProductsImagesResponse,
  });

  return imagePath;
}

/**
 * 商品を作る。
 *
 * @remarks
 * 自然キーを持たないため**再送しません**。同じ本文を二度送れば商品が 2 件できます。
 *
 * @param draft - 作成する商品の内容
 * @returns 作成された商品
 */
export async function createProduct(draft: ProductDraft): Promise<Product> {
  const wire = await getUserScopedClient().request({
    path: "/v1/products",
    method: "POST",
    body: {
      name: draft.name,
      description: draft.description,
      price: draft.price,
      quantity: draft.quantity,
      stockWarningThreshold: draft.stockWarningThreshold,
      categoryId: draft.categoryId,
      statusId: draft.statusId,
      publishedAt: toWirePublishedAt(draft.publishedAt),
      images: draft.images.map(toWireImage),
    } satisfies ProductsPostRequest,
    schema: PostProductsResponse,
  });

  return toProduct(wire);
}

/**
 * 商品を更新する。
 *
 * @remarks
 * 在庫数を送りません。在庫は加算で動かす別の口が持ちます。
 *
 * 画像は**集合ごと置き換わります**。差分ではないため、残したい画像も併せて送ります。
 *
 * 版が現在値と食い違えば wrapper が `conflict` へ正規化します。呼び出し側はそれを、取り直して
 * から送り直す合図として扱います。
 *
 * @param id - 対象の商品
 * @param edit - 更新後の内容
 * @returns 更新後の商品
 */
export async function updateProduct(id: ProductId, edit: ProductEdit): Promise<Product> {
  const wire = await getUserScopedClient().request({
    path: `/v1/products/${encodeURIComponent(id)}`,
    method: "PATCH",
    body: {
      version: edit.version,
      name: edit.name,
      description: edit.description,
      price: edit.price,
      stockWarningThreshold: edit.stockWarningThreshold,
      categoryId: edit.categoryId,
      statusId: edit.statusId,
      publishedAt: toWirePublishedAt(edit.publishedAt),
      images: edit.images.map(toWireImage),
    } satisfies ProductPatchRequest,
    schema: PatchProductsDetailResponse,
  });

  return toProduct(wire);
}

/**
 * 在庫を増減する。
 *
 * @remarks
 * 送るのは**増減量であって、更新後の在庫数ではありません**。契約が相対値を受け取るため、読んだ
 * 時点から送るまでの間に売れた分・別の主体が補充した分は打ち消されず、合成されます。
 *
 * **再送しません。** 同じ増減量を二度送れば二度加算されます。自然キーを持たない加算であり、
 * 応答が返らなかったときに成立したかどうかは、取り直して確かめる以外にありません。
 *
 * 増減後の在庫が保持できる範囲を外れる要求は、wrapper が `validation` へ正規化します。
 *
 * @param id - 対象の商品
 * @param delta - 増減量。正で補充、負で差し引き
 * @returns 増減後の商品
 */
export async function adjustProductStock(id: ProductId, delta: number): Promise<Product> {
  const wire = await getUserScopedClient().request({
    path: `/v1/products/${encodeURIComponent(id)}/stock`,
    method: "PATCH",
    body: { delta } satisfies ProductStockPatchRequest,
    schema: PatchProductsStockResponse,
  });

  return toProduct(wire);
}
