"use server";

import { revalidatePath } from "next/cache";
import { RedirectType, redirect } from "next/navigation";
import { z } from "zod";

import { getMyCart, removeMyCartItem, setMyCartItem } from "@/adapters/server/api/cart";
import { createPurchase, PURCHASE_COUPON_FIELD } from "@/adapters/server/api/purchases";
import { findAppError, isUnauthenticated } from "@/errors/app-error";
import { getDefaultErrorMeta, resolveErrorMeta } from "@/errors/error-catalog";
import { ErrorKind } from "@/errors/error-kind";
import { errorMetaFrom } from "@/errors/error-meta";
import { loginPath } from "@/features/auth/facade/paths";
import { getLogger, reportQuietly } from "@/logging/logging.server";
import { actionStateFromError, failedActionState } from "@/model/action-state";
import type { Cart } from "@/model/cart/cart";
import { type CouponId, toCouponId } from "@/model/coupon/coupon";
import { IDEMPOTENCY_KEY_FIELD } from "@/model/idempotency-key";
import type { PurchaseOrderLine } from "@/model/purchase/purchase";
import { CHECKOUT_PATH } from "./facade/paths/paths";
import { ACCEPT_PRICE_CHANGE_FIELD, COUPON_ID_FIELD } from "./form-fields";
import type { PlaceOrderFormState } from "./form-state";
import { hasPriceChangedLines, orderLinesOf, priceChangedLines } from "./order";
import { purchaseCompletePath } from "./paths";

const INVALID_REQUEST_MESSAGE = "画面を開き直してから、もう一度お試しください。";
const NOTHING_TO_ORDER_MESSAGE =
  "購入できる商品がありません。カートの内容を確かめてから、もう一度お試しください。";
const CONFLICT_MESSAGE =
  "確定するあいだに在庫か価格が変わりました。内容を確かめてから、もう一度お試しください。";
const PRICE_CHANGED_MESSAGE = "金額が変わりました。内容を確かめてから、もう一度お試しください。";
const COUPON_REJECTED_MESSAGE =
  "選んだクーポンを使えなかったため、注文は確定していません。クーポンを選び直してください。";
const COUPON_REJECTED_FIELD_MESSAGE = "このクーポンは使えなくなりました。選び直してください。";

/**
 * 送信に載ったクーポンを読む。
 *
 * @param formData - 送信された入力
 * @returns 載っていなければ null。識別子として読めなければ undefined
 */
function readCouponId(formData: FormData): CouponId | null | undefined {
  const raw = formData.get(COUPON_ID_FIELD);

  if (raw === null) {
    return null;
  }

  const parsed = z.uuid().safeParse(raw);

  return parsed.success ? toCouponId(parsed.data) : undefined;
}

/**
 * 確定がクーポンを理由に拒まれたか。
 *
 * @param error - 確定で投げられたエラー
 * @returns 接続先がクーポンを名指しして拒んでいれば true
 */
function isCouponRejected(error: unknown): boolean {
  return (
    findAppError(error)?.kind === ErrorKind.VALIDATION &&
    (errorMetaFrom(error)?.details ?? []).includes(PURCHASE_COUPON_FIELD)
  );
}

/**
 * 確定で投げられたエラーを、画面へ返す状態に写す。
 *
 * @remarks
 * 認証が切れていればログイン画面へ送るため、戻りません。
 *
 * @param error - 確定で投げられたエラー
 * @returns 確定の失敗。分類つき
 */
function purchaseFailureState(error: unknown): PlaceOrderFormState {
  if (isUnauthenticated(error)) redirect(loginPath(CHECKOUT_PATH));

  if (findAppError(error)?.kind === ErrorKind.CONFLICT) {
    return failedActionState({ formError: CONFLICT_MESSAGE, kind: ErrorKind.CONFLICT });
  }

  if (isCouponRejected(error)) {
    revalidatePath(CHECKOUT_PATH);

    return failedActionState({
      formError: COUPON_REJECTED_MESSAGE,
      fieldErrors: { [COUPON_ID_FIELD]: [COUPON_REJECTED_FIELD_MESSAGE] },
      kind: ErrorKind.VALIDATION,
    });
  }

  return actionStateFromError(error);
}

/**
 * 購入を送る前の失敗を、画面へ返す状態に写す。
 *
 * @remarks
 * 分類を付けません。付けると、送っていない購入の結果として画面が読み、キーを替えるか、結果が
 * 分からないことにします。認証が切れていればログイン画面へ送るため、戻りません。
 *
 * @param error - カートの取得か置き直しで投げられたエラー
 * @returns 理由だけを持つ失敗
 */
function unsentFailureState(error: unknown): PlaceOrderFormState {
  if (isUnauthenticated(error)) redirect(loginPath(CHECKOUT_PATH));

  reportQuietly(() =>
    getLogger().warn("購入の前にカートを読めないか、置き直せませんでした", {
      cause: String(findAppError(error)?.cause ?? error),
    }),
  );

  const { message } = resolveErrorMeta(error) ?? getDefaultErrorMeta(ErrorKind.INTERNAL);

  return failedActionState({ formError: message });
}

/**
 * カートから購入した明細を取り除く。取り除けなくても投げない。
 *
 * @remarks
 * 購入は成立済みで、後始末の失敗は完了の表示を妨げません（[機能要件](../../../docs/spec/route/shop/checkout/page.function.md#after-it-succeeds)）。
 *
 * 買った明細だけを取り除きます。カートを丸ごと空にすると、買えなくて今回の購入から外れた明細まで
 * 消え、利用者が選び直す手掛かりを失います。
 *
 * @param lines - 取り除く対象の明細。
 */
async function removeOrderedLines(lines: readonly PurchaseOrderLine[]): Promise<void> {
  try {
    await Promise.all(lines.map(({ productId }) => removeMyCartItem(productId)));
  } catch (cause) {
    reportQuietly(() =>
      getLogger().warn("購入した明細をカートから取り除けませんでした", { cause: String(cause) }),
    );
  }
}

/**
 * 値が変わった明細を、今の価格で承知したものとして置き直す。
 *
 * @remarks
 * 設定（絶対値）を送ると、提示済みの価格が今の価格へ置き直されます
 * （[機能要件](../../../docs/spec/route/shop/checkout/page.function.md#line-items-included-in-the-purchase)）。**利用者が確認の上で選んだときだけ**呼びます。
 *
 * @param lines - 承知した明細（新しい数量を含む）。
 */
async function acceptPriceChanges(lines: readonly PurchaseOrderLine[]): Promise<void> {
  await Promise.all(lines.map(({ productId, quantity }) => setMyCartItem(productId, quantity)));
}

/**
 * 購入を確定する。
 *
 * @remarks
 * **値が変わっていたら、承知したという合図が無い限り送りません。** 画面は押す前に確かめますが、
 * 確かめた後に変わることもあります。合図があれば、その明細を今の価格で置き直してから購入します。
 *
 * **冪等キーは送信に載った値をそのまま接続先へ渡します。** 鍵を作り、いつ新しくするかは画面が
 * 決めます。
 *
 * **クーポンを理由に拒まれたら、候補を取り直してから返します。** 拒まれたクーポンは取り直した候補に
 * 並びません（[機能要件](../../../docs/spec/route/shop/checkout/page.function.md#submitting-the-order)）。
 *
 * **送るのは積み増しではなく置き換えです。** 確定した後の確認画面はもう見せる内容を持たず、
 * 被せた overlay の中から確定したときは、その overlay が積んだ 1 件が戻り先として残ります。
 *
 * @param _previous - 直前の状態。`useActionState` が渡すが、確定はこれを読まない
 * @param formData - 送信された入力
 * @returns 確定の結果。分類が付くのは、購入の要求が失敗したときだけ
 */
export async function placeOrderAction(
  _previous: PlaceOrderFormState,
  formData: FormData,
): Promise<PlaceOrderFormState> {
  const idempotencyKey = z.uuid().safeParse(formData.get(IDEMPOTENCY_KEY_FIELD));

  const couponId = readCouponId(formData);

  if (!idempotencyKey.success || couponId === undefined) {
    return failedActionState({ formError: INVALID_REQUEST_MESSAGE });
  }

  const accepted = formData.get(ACCEPT_PRICE_CHANGE_FIELD) !== null;
  let cart: Cart;

  try {
    cart = await getMyCart();

    if (hasPriceChangedLines(cart)) {
      if (!accepted) {
        return failedActionState({ formError: PRICE_CHANGED_MESSAGE });
      }

      await acceptPriceChanges(priceChangedLines(cart));
      cart = await getMyCart();
    }
  } catch (error) {
    return unsentFailureState(error);
  }

  const lines = orderLinesOf(cart);

  if (lines.length === 0) {
    return failedActionState({ formError: NOTHING_TO_ORDER_MESSAGE });
  }

  let purchaseCode: string;

  try {
    purchaseCode = await createPurchase(lines, idempotencyKey.data, couponId);
  } catch (error) {
    return purchaseFailureState(error);
  }

  await removeOrderedLines(lines);

  // 経路を 1 つ指定しても外枠は古いままなので、layout の段で無効にする。買った直後の画面に、
  // 買った物が残って見えることになる。
  // eslint-disable-next-line project-rules/no-app-wide-revalidate -- 明細は外枠に出る
  revalidatePath("/", "layout");

  redirect(purchaseCompletePath(purchaseCode), RedirectType.replace);
}
