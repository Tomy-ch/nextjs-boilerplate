"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { cancelMyPurchase, payMyPurchase } from "@/adapters/server/api/purchases";
import { findAppError, isUnauthenticated } from "@/errors/app-error";
import { ErrorKind } from "@/errors/error-kind";
import { loginPath } from "@/features/auth/facade/paths";
import {
  actionStateFromError,
  failedActionState,
  succeededActionState,
} from "@/model/action-state";

import { purchaseDetailPath } from "./facade/paths/paths";
import { PURCHASE_TRANSITION_FORM_NAMES } from "./form-names";
import {
  CANCEL_CONFLICT_MESSAGE,
  PAY_CONFLICT_MESSAGE,
  type PurchaseTransitionState,
  TRANSITION_TARGET_LOST_MESSAGE,
} from "./form-state";

/**
 * 送信から対象の購入を取り出す。載っていなければ null。
 *
 * @param formData - 送信された FormData。
 * @returns 購入コード。取り出せなければ null。
 */
function readPurchaseCode(formData: FormData): string | null {
  const code = formData.get(PURCHASE_TRANSITION_FORM_NAMES.purchaseCode);

  return typeof code === "string" && code !== "" ? code : null;
}

/**
 * 購入 1 件の状態を進め、結果を画面の状態へ写す。
 *
 * @remarks
 * 成立したら `refresh()` で詳細を取り直させる。409 にだけ専用文言を当てる
 * （[機能要件](<../../../docs/spec/route/shop/purchases/[code]/page.function.md#conflict-409>)）。
 *
 * @param formData - 送信された FormData。対象の購入コードを含む。
 * @param transition - 実際に状態を進める呼び出し（キャンセル or 支払い）。
 * @param conflictMessage - 409 で拒まれたときに出す専用の文言。
 * @returns 進めた結果の画面向け状態。
 */
async function runTransition(
  formData: FormData,
  transition: (purchaseCode: string) => Promise<void>,
  conflictMessage: string,
): Promise<PurchaseTransitionState> {
  const purchaseCode = readPurchaseCode(formData);

  if (purchaseCode === null) {
    return failedActionState({ formError: TRANSITION_TARGET_LOST_MESSAGE });
  }

  try {
    await transition(purchaseCode);
  } catch (error) {
    if (isUnauthenticated(error)) redirect(loginPath(purchaseDetailPath(purchaseCode)));

    if (findAppError(error)?.kind === ErrorKind.CONFLICT) {
      return failedActionState({ formError: conflictMessage, kind: ErrorKind.CONFLICT });
    }

    return actionStateFromError(error);
  }

  refresh();

  return succeededActionState(undefined);
}

/**
 * 購入をキャンセルする。
 *
 * @remarks
 * 主体を断言しない
 * （[機能要件](<../../../docs/spec/route/shop/purchases/[code]/page.function.md#no-actor-assertion>)）。
 *
 * @param _previous - `useActionState` が渡す直前の状態。ここでは参照しない。
 * @param formData - 送信された FormData。対象の購入コードを含む。
 * @returns 進めた結果の画面向け状態。
 */
export async function cancelPurchaseAction(
  _previous: PurchaseTransitionState,
  formData: FormData,
): Promise<PurchaseTransitionState> {
  return runTransition(formData, cancelMyPurchase, CANCEL_CONFLICT_MESSAGE);
}

/**
 * 購入を支払う。主体を断言しない理由は {@link cancelPurchaseAction} と同じ。
 *
 * @param _previous - `useActionState` が渡す直前の状態。ここでは参照しない。
 * @param formData - 送信された FormData。対象の購入コードを含む。
 * @returns 進めた結果の画面向け状態。
 */
export async function payPurchaseAction(
  _previous: PurchaseTransitionState,
  formData: FormData,
): Promise<PurchaseTransitionState> {
  return runTransition(formData, payMyPurchase, PAY_CONFLICT_MESSAGE);
}
