"use client";

import { useCallback } from "react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/design-system/overlay/alert-dialog/alert-dialog";

import { WITHDRAW_FORM_NAMES } from "../../form-names";
import type { AdminUserRow } from "../../row";
import { WithdrawSubmitButton } from "../submit-button/submit-button";

/** `UserWithdrawDialog` の props。 */
export type UserWithdrawDialogProps = {
  /** 確認している相手。確認していなければ null。 */
  target: AdminUserRow | null;
  /** 確認をやめたことを伝える。 */
  onDismiss: () => void;
  /** 退会の送信先。 */
  formAction: (formData: FormData) => void;
};

/**
 * 退会させる前の確認。
 *
 * @remarks
 * このダイアログは確認だけを担います。結果は、閉じた後も読めるように
 * 外側の [`WithdrawFeedback`](../withdraw-feedback/withdraw-feedback.tsx) が表示します。
 */
export function UserWithdrawDialog({ formAction, onDismiss, target }: UserWithdrawDialogProps) {
  // 開くのは行の操作が選ばれたときだけで、この面は trigger を持たない。したがって開閉の合図が
  // 来るのは閉じるときに限られる。
  const close = useCallback(() => onDismiss(), [onDismiss]);

  return (
    <AlertDialog onOpenChange={close} open={target !== null}>
      <AlertDialogContent>
        <form action={formAction}>
          <input name={WITHDRAW_FORM_NAMES.userId} type="hidden" value={target?.id ?? ""} />
          <input name={WITHDRAW_FORM_NAMES.userName} type="hidden" value={target?.name ?? ""} />
          <AlertDialogHeader>
            <AlertDialogTitle>{target?.name} を退会させますか？</AlertDialogTitle>
            <AlertDialogDescription>
              退会させると元に戻せません。進行中の購入が残っている場合は退会できません。
              退会が成立しても、関連データの処理や一覧への反映には時間がかかることがあります。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel type="button">やめる</AlertDialogCancel>
            <WithdrawSubmitButton />
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
