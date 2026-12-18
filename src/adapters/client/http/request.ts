import { type $ZodType, safeParse } from "zod/v4/core";

import { assertRequestTargetWithinBudget } from "@/adapters/http/url-budget";
import { MAX_URL_BYTES } from "@/config/http/http.client";
import { createAppError } from "@/errors/app-error";
import { ErrorKind, type ErrorKind as ErrorKindType } from "@/errors/error-kind";

/**
 * 応答の status に対応する分類。
 *
 * @remarks
 * 載せるのは、呼び出し側が扱いを変える分類だけです。BFF が返すのは自分で組み立てた応答なので、
 * それ以外の失敗はどれも「取得できなかった」に畳まれます。
 *
 * `414` を載せるのは、経路の中継が返すためです。予算を広く取りすぎた設定では送信前の判定を
 * すり抜け、ブラウザには中継が組み立てた応答だけが返ります。
 *
 * **`401` / `403` / `404` を内部の失敗へ畳みません。** 呼び出し側が入り直しの促しや購読の
 * 打ち切りを分けるためです（[adapters の README](../../README.md#browser-originated-fetch-endpoints)）。
 */
const KIND_BY_STATUS: Readonly<Partial<Record<number, ErrorKindType>>> = {
  400: ErrorKind.INVALID_ARGUMENT,
  401: ErrorKind.UNAUTHENTICATED,
  403: ErrorKind.PERMISSION_DENIED,
  404: ErrorKind.NOT_FOUND,
  414: ErrorKind.URI_TOO_LONG,
};

/** 呼び出し 1 件の指定。既定は打ち切りも持たない GET。 */
export type RequestOptions = {
  /** 条件が変わった、または画面を離れたときに取得を打ち切る合図。 */
  readonly signal?: AbortSignal;
  /**
   * HTTP メソッド。既定は `GET`。
   *
   * @remarks
   * **本文を載せる口を持ちません。** 引数を持たない要求（取得、購読の発券）だけがここを通ります。
   */
  readonly method?: "GET" | "POST";
};

/**
 * 同一オリジンの BFF を叩き、応答を検証して返す。
 *
 * @remarks
 * ブラウザから出る fetch 要求はここだけを通ります（`EventSource` によるストリーム接続は通りません。
 * `client/stream/subscription.ts` 参照）。timeout・再試行・遮断を持たない理由は
 * [adapters の README](../../README.md#browser-originated-fetch-endpoints) が持ちます。
 *
 * **送る前に予算を確かめます。** 予算を超えた要求は経路の中継が弾き、返るのは中継が
 * 組み立てた応答です。送る前に落とせば、条件が多すぎることを画面が同じ 1 つの分類で扱えます。
 *
 * 生の status を投げ直さず分類へ写します。呼び出し側は「入力が悪いのか、取得できなかったのか」
 * だけを見て表示を決めます。
 *
 * @typeParam T - 検証を通過した応答本体の型（`schema` の推論結果）
 * @param path - 同一オリジンの絶対パス。クエリを含み、percent-encode 済みであること
 * @param schema - 応答の検証スキーマ。core の型を受けるため、`zod` と `zod/mini` のどちらも渡せる
 * @param options - 打ち切りの合図と、取得以外の要求で使う method
 * @returns 検証を通過した応答本体（`schema` が推論する `T`）
 * @throws 送る前に URL が予算を超えているとき（`uri-too-long`）、応答が `ok` でないとき、または
 *   検証に失敗したときに `AppError` を投げる。通信そのものの失敗・打ち切り（`AbortError`）・JSON
 *   として読めない応答は `AppError` に包まず、そのまま伝わる
 */
export async function request<T>(
  path: string,
  schema: $ZodType<T>,
  options: RequestOptions = {},
): Promise<T> {
  assertRequestTargetWithinBudget(path, MAX_URL_BYTES);

  const response = await fetch(path, {
    method: options.method ?? "GET",
    headers: { accept: "application/json" },
    signal: options.signal,
  });

  if (!response.ok) {
    throw createAppError(KIND_BY_STATUS[response.status] ?? ErrorKind.INTERNAL);
  }

  const parsed = safeParse(schema, await response.json());

  if (!parsed.success) {
    throw createAppError(ErrorKind.INTERNAL, { cause: parsed.error });
  }

  return parsed.data;
}
