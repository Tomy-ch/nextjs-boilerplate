"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { FormFeedback } from "@/components/app-starter/form-feedback/form-feedback";
import { Button } from "@/components/design-system/action/button/button";
import { BUTTON_VARIANT } from "@/components/design-system/action/button/button.definition";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/design-system/overlay/alert-dialog/alert-dialog";
import { idleActionState } from "@/model/action-state";

import { withdrawAction } from "../../../actions";
import type { WithdrawFormState } from "../../../form-state";

const CONFIRM_LABEL = "退会する";
const PENDING_LABEL = "退会しています…";

/**
 * 確認 dialog の中の実行ボタン。
 *
 * @remarks
 * 送信中は押せなくします。二重送信の防止と、押した操作が進んでいることの表示を兼ねます。
 *
 * `useFormStatus` は `form` の子でしか状態を読めないため、ボタンを別の部品に切り出しています。
 */
function WithdrawSubmit() {
  const { pending } = useFormStatus();
  const label = pending ? PENDING_LABEL : CONFIRM_LABEL;

  return (
    <Button disabled={pending} type="submit" variant={BUTTON_VARIANT.DESTRUCTIVE}>
      {label}
    </Button>
  );
}

/**
 * 確認 dialog の中身。
 *
 * @remarks
 * **送信の状態をここで持ちます。** dialog を閉じると Radix がこの木ごと外すので、開き直した
 * ときに前回の失敗が残りません。外側で持つと、何も送っていない dialog が前回の文言を出します。
 */
function WithdrawDialogBody() {
  const [state, formAction] = useActionState<WithdrawFormState, FormData>(
    withdrawAction,
    idleActionState(),
  );

  return (
    <form action={formAction}>
      <AlertDialogHeader>
        <AlertDialogTitle>退会してもよろしいですか？</AlertDialogTitle>
        <AlertDialogDescription>
          アカウントと登録情報は利用できなくなり、元に戻すことはできません。購入の取り消しや
          在庫の戻しは順次処理されるため、退会の直後は反映されていないことがあります。
          進行中の購入が残っている場合は退会できません。
        </AlertDialogDescription>
      </AlertDialogHeader>
      <div className="mt-4 empty:hidden">
        {state.status === "error" && state.formError !== null ? (
          <FormFeedback
            description={state.formError}
            title="退会できませんでした"
            variant="destructive"
          />
        ) : null}
      </div>
      <AlertDialogFooter className="mt-6">
        <AlertDialogCancel type="button">キャンセル</AlertDialogCancel>
        <WithdrawSubmit />
      </AlertDialogFooter>
    </form>
  );
}

/**
 * 退会。押すと確認 dialog を開く。
 *
 * @remarks
 * 確認は `AlertDialogAction` ではなく form の submit で行い、失敗の文言も dialog の内側に置きます
 * （`docs/spec/route/shop/mypage/page.screen.md#account-closure`）。開いているあいだ外側は
 * `aria-hidden` で支援技術から届かないためです。閉じるのは成立して画面が変わるときだけです。
 *
 * 文言は即時反映を約束しません（`docs/spec/route/shop/mypage/page.function.md#account-closure`）。
 */
export function WithdrawButton() {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button className="w-full" variant={BUTTON_VARIANT.DESTRUCTIVE}>
          {CONFIRM_LABEL}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <WithdrawDialogBody />
      </AlertDialogContent>
    </AlertDialog>
  );
}
