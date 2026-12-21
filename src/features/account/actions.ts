"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  findRegistrationForAttempt,
  registerUser,
  updateMyProfile,
  withdrawMe,
} from "@/adapters/server/api/users";
import { findAppError, isUnauthenticated } from "@/errors/app-error";
import { ErrorKind } from "@/errors/error-kind";
import { loginPath } from "@/features/auth/facade/paths";
import {
  actionStateFromError,
  failedActionState,
  succeededActionState,
} from "@/model/action-state";
import { MYPAGE_PATH, PROFILE_EDIT_PATH } from "./facade/paths/paths";
import type { ProfileFormState, WithdrawFormState } from "./form-state";
import { REGISTRATION_ATTEMPT_FIELD } from "./onboarding/form-names";
import { parseRegistrationForm } from "./onboarding/parse-registration-form";
import { parseProfileForm } from "./parse-profile-form";
import { ONBOARDING_PATH } from "./paths";
import { toProfileFieldErrors } from "./profile-rejection";

const INVALID_INPUT_MESSAGE = "入力内容を確認してください。";
const BROKEN_REQUEST_MESSAGE = "登録の要求を受け取れませんでした。画面を開き直してください。";
const REGISTER_CONFLICT_MESSAGE =
  "この内容では登録できませんでした。すでに登録が済んでいるか、他の登録と重複しています。";
const WITHDRAW_CONFLICT_MESSAGE =
  "進行中の購入が残っているため退会できません。購入が完了またはキャンセルされてから、もう一度お試しください。";

/**
 * 接続先が項目を名指しして拒んだときの状態。
 *
 * @remarks
 * 送る前の検証が弾いたときと同じ形（フォーム全体の文言 + 項目ごとの文言）を返します。画面はどちらで
 * 弾かれたかを知らずに出せます。
 *
 * **名指しが 1 つも読めなければ何も返しません**（`toProfileFieldErrors` が空を返す）。分類ごとの
 * 文言は呼び出し元が {@link actionStateFromError} で付けます。
 *
 * @param error 送信で投げられたエラー
 * @returns 名指しがあれば失敗の状態。無ければ undefined
 */
function rejectedFieldsState(error: unknown): ProfileFormState | undefined {
  const fieldErrors = toProfileFieldErrors(error);

  return Object.keys(fieldErrors).length === 0
    ? undefined
    : failedActionState({
        formError: INVALID_INPUT_MESSAGE,
        fieldErrors,
        kind: ErrorKind.VALIDATION,
      });
}

/**
 * プロフィールを更新する。
 *
 * @remarks
 * 入力の読み取りと検証は `parseProfileForm` が持ちます。ここが持つのは**編成**だけで、解いて、
 * 渡して、結果を分類します。
 *
 * 成功しても画面を移しません（`docs/spec/route/shop/mypage/edit/page.screen.md#submission-result`）。
 * マイページは次に開いたとき新しい内容が出るよう、ここで再検証を要求します。
 *
 * @param _previous - 直前のフォーム状態。ここでは参照しない
 * @param formData - 送信された `FormData`
 * @returns 検証または更新の結果を表すフォーム状態
 */
export async function updateProfileAction(
  _previous: ProfileFormState,
  formData: FormData,
): Promise<ProfileFormState> {
  const parsed = parseProfileForm(formData);

  if (!parsed.ok) {
    return failedActionState({
      formError: INVALID_INPUT_MESSAGE,
      fieldErrors: parsed.fieldErrors,
    });
  }

  try {
    await updateMyProfile(parsed.profile);
  } catch (error) {
    if (isUnauthenticated(error)) redirect(loginPath(PROFILE_EDIT_PATH));

    return rejectedFieldsState(error) ?? actionStateFromError(error);
  }

  revalidatePath(MYPAGE_PATH);

  return succeededActionState(undefined);
}

/**
 * 登録の失敗をフォームに伝え、登録済みになっていれば手続きを継続する。
 * @param error - 登録または登録状態の照会で発生したエラー
 * @param attempt - 登録フォームが属する試行
 * @param returnUrl - 認証後の復帰先
 * @returns 登録操作を続けられないときのフォーム状態
 */
async function handleRegistrationFailure(
  error: unknown,
  attempt: string,
  returnUrl: string,
): Promise<ProfileFormState> {
  if (isUnauthenticated(error)) redirect(loginPath(returnUrl));

  const kind = findAppError(error)?.kind;
  if (
    kind !== ErrorKind.CONFLICT &&
    kind !== ErrorKind.UNAVAILABLE &&
    kind !== ErrorKind.CANCELED &&
    kind !== ErrorKind.INTERNAL
  ) {
    return rejectedFieldsState(error) ?? actionStateFromError(error);
  }

  let registered: boolean;
  try {
    registered = (await findRegistrationForAttempt(attempt)) === "registered";
  } catch (cause) {
    if (isUnauthenticated(cause)) redirect(loginPath(returnUrl));
    return actionStateFromError(cause);
  }
  if (registered) redirect(ONBOARDING_PATH);
  if (kind === ErrorKind.CONFLICT) {
    return failedActionState({ formError: REGISTER_CONFLICT_MESSAGE, kind });
  }
  return rejectedFieldsState(error) ?? actionStateFromError(error);
}

/**
 * 利用者として登録する。
 *
 * @remarks
 * 成立したら戻り先へ送ります（`docs/spec/route/auth/onboarding/page.function.md#submission`）。
 * 戻り先は画面が hidden で載せています。
 *
 * 冪等キーは画面が載せたものをそのまま渡します（`newIdempotencyKey`）。
 *
 * `409` にだけ専用の文言を当てます。
 *
 * @param _previous - 直前のフォーム状態。ここでは参照しない
 * @param formData - 送信された `FormData`
 * @returns 検証または登録に失敗したときのフォーム状態。成立した場合は戻り先へ redirect するため戻らない
 */
export async function registerAction(
  _previous: ProfileFormState,
  formData: FormData,
): Promise<ProfileFormState> {
  const parsed = parseRegistrationForm(formData);

  if (parsed.status === "broken-request") {
    return failedActionState({ formError: BROKEN_REQUEST_MESSAGE });
  }

  if (parsed.status === "invalid-input") {
    return failedActionState({
      formError: INVALID_INPUT_MESSAGE,
      fieldErrors: parsed.fieldErrors,
    });
  }

  const attempt = formData.get(REGISTRATION_ATTEMPT_FIELD);
  if (typeof attempt !== "string" || attempt === "") {
    return failedActionState({ formError: BROKEN_REQUEST_MESSAGE });
  }
  try {
    if ((await findRegistrationForAttempt(attempt)) === "eligible") {
      await registerUser(parsed.profile, parsed.idempotencyKey);
    }
  } catch (error) {
    return handleRegistrationFailure(error, attempt, parsed.returnUrl);
  }

  redirect(ONBOARDING_PATH);
}

/**
 * 退会する。
 *
 * @remarks
 * 成立したら session は破棄済みなのでトップへ送ります
 * （`docs/spec/route/shop/mypage/page.function.md#account-closure`）。
 *
 * **{@link withdrawMe} が返す送り先を経由してから戻します。** 経由する先を持たない IdP なら
 * 直接トップへ送ります。
 *
 * `409` にだけ専用の文言を当てます。
 *
 * @param _previous - 直前のフォーム状態。ここでは参照しない
 * @param _formData - 送信された `FormData`。ここでは参照しない
 * @returns 失敗したときのフォーム状態。成立した場合は redirect するため戻らない
 */
export async function withdrawAction(
  _previous: WithdrawFormState,
  _formData: FormData,
): Promise<WithdrawFormState> {
  let destination: string | null;

  try {
    destination = await withdrawMe();
  } catch (error) {
    if (isUnauthenticated(error)) redirect(loginPath(MYPAGE_PATH));

    if (findAppError(error)?.kind === ErrorKind.CONFLICT) {
      return failedActionState({ formError: WITHDRAW_CONFLICT_MESSAGE, kind: ErrorKind.CONFLICT });
    }

    return actionStateFromError(error);
  }

  redirect(destination ?? "/");
}
