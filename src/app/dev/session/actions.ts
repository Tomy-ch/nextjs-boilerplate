"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { isDevelopmentAccessAllowed } from "@/adapters/server/auth/development-access";
import { beginDevelopmentSession, ownedSignInEnabled } from "@/adapters/server/auth/session";
import { discardTestSession, issueTestSession } from "@/adapters/server/auth/test-session";
import type {
  DevSessionFormState,
  DiscardSessionFormState,
} from "@/features/dev-session/form-state";
import { parseDevSessionForm } from "@/features/dev-session/parse-session-form";
import { RETURN_URL_PARAM } from "@/features/dev-session/paths";
import {
  actionStateFromError,
  failedActionState,
  succeededActionState,
} from "@/model/action-state";
import { toSafeReturnUrl } from "@/model/return-url";

import { toSessionInput } from "./to-session-input";

const CLOSED_MESSAGE = "この口は、開発と CI の手元の宛先でだけ開きます。";
const INVALID_INPUT_MESSAGE = "指定を確認してください。";

/**
 * IdP を通さずに session を発行する。
 *
 * @remarks
 * **開ける環境の判定をここでも行います。** 画面の側でも同じ判定をしていますが、Server Action は
 * 画面とは別の入口であり、画面を経由せずに呼べます。入口ごとに閉じていなければ、閉じたことに
 * なりません。
 *
 * **トークンを IdP から取るかどうかの分岐は `to-session-input.ts` の `toSessionInput` が持ちます。**
 * 取れなかったときは発行そのものを行いません —— 検証される先があるのにトークンだけ偽物、という
 * session を作ると、失敗が API を叩くところまで遅れて現れます。
 *
 * 戻り先の安全性は `toSafeReturnUrl`（`model/return-url.ts`）が持ちます。
 *
 * **認可の往復の途中の送信はここへ来ません。** あちらは `/dev/session/authorize` へ素の form で
 * 送ります。理由は `features/dev-session/paths.ts` の `DEV_AUTHORIZE_PATH` が持ちます。
 *
 * @param _previous - 直前の action state（本体では参照しない）。
 * @param formData - 発行フォームの送信内容。
 * @returns 送信結果を表す action state。成立時は戻り先へ redirect するため戻らない。
 */
export async function issueDevSessionAction(
  _previous: DevSessionFormState,
  formData: FormData,
): Promise<DevSessionFormState> {
  if (!(await isDevelopmentAccessAllowed())) {
    return failedActionState({ formError: CLOSED_MESSAGE });
  }

  const parsed = parseDevSessionForm(formData);

  if (!parsed.ok) {
    return failedActionState({
      formError: INVALID_INPUT_MESSAGE,
      fieldErrors: parsed.fieldErrors,
    });
  }

  try {
    const binding = ownedSignInEnabled() ? await beginDevelopmentSession() : undefined;
    const spec = await toSessionInput(parsed.input);
    if (binding === undefined) await issueTestSession(spec);
    else await issueTestSession(spec, binding);
  } catch (error) {
    return actionStateFromError(error);
  }

  redirect(toSafeReturnUrl(formData.get(RETURN_URL_PARAM)));
}

/**
 * 発行した session を捨てる。
 *
 * @remarks
 * 画面に留まります。捨てた結果は同じ画面が出し直す「いまの session」に現れるため、別の場所へ
 * 送る理由がありません。
 *
 * @param _previous - 直前の action state（本体では参照しない）。
 * @param _formData - 使わない（送信内容を必要としない操作のため）。
 * @returns 送信結果を表す action state。
 */
export async function discardDevSessionAction(
  _previous: DiscardSessionFormState,
  _formData: FormData,
): Promise<DiscardSessionFormState> {
  if (!(await isDevelopmentAccessAllowed())) {
    return failedActionState({ formError: CLOSED_MESSAGE });
  }

  try {
    await discardTestSession();
  } catch (error) {
    return actionStateFromError(error);
  }

  refresh();

  return succeededActionState(undefined);
}
