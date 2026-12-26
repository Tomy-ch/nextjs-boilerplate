"use client";

import { useCallback } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/design-system/action/button/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/design-system/overlay/alert-dialog/alert-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/design-system/status/alert/alert";
import { IDEMPOTENCY_KEY_FIELD } from "@/model/idempotency-key";
import { OPEN_OUTCOME_TITLE } from "../../../../open-outcome";
import { BULK_ISSUE_CONFIRMED_VALUE, BULK_ISSUE_FORM_NAMES } from "../../form-state";
import type { BulkIssueConfirmation } from "../../issue-summary";

export type BulkIssueConfirmDialogProps = {
  /** 確認を表示するか。 */
  readonly open: boolean;
  /** 応答待ちの間は確認を閉じさせない。 */
  readonly pending: boolean;
  /** 確認を取り消したときの操作。 */
  readonly onDismiss: () => void;
  /** 確認済みの内容を送る操作。 */
  readonly formAction: (formData: FormData) => void;
  /** 送信する欄と読み上げる条件。 */
  readonly confirmation: BulkIssueConfirmation;
  /** 再送を同じ発行へ畳むキー。 */
  readonly idempotencyKey: string;
  /** 確認内に出す全体の拒否。 */
  readonly failures: readonly string[];
  /** いまのキーで送った発行に、結果の定まらないものが残っているか。失敗の見出しを変える。 */
  readonly outcomeOpen: boolean;
};

/** 送信中は操作名を切り替えて二重送信を止める。 */
function BulkIssueSubmit() {
  const { pending } = useFormStatus();

  return (
    <Button pending={pending} pendingLabel="発行しています…" type="submit">
      全員へ発行する
    </Button>
  );
}

/** 取り消せない一括発行の条件と影響を送信前に確認する。 */
export function BulkIssueConfirmDialog({
  confirmation,
  failures,
  formAction,
  idempotencyKey,
  onDismiss,
  open,
  outcomeOpen,
  pending,
}: BulkIssueConfirmDialogProps) {
  /** 応答待ち以外で確認が閉じられたことを伝える。
   * @param nextOpen - 次に開いているか
   */
  const changeOpen = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen && !pending) onDismiss();
    },
    [onDismiss, pending],
  );

  return (
    <AlertDialog onOpenChange={changeOpen} open={open}>
      <AlertDialogContent>
        <form action={formAction} className="grid gap-4">
          {confirmation.fields.map(([name, value]) => (
            <input key={name} name={name} type="hidden" value={value} />
          ))}
          <input name={IDEMPOTENCY_KEY_FIELD} type="hidden" value={idempotencyKey} />
          <input
            name={BULK_ISSUE_FORM_NAMES.confirmed}
            type="hidden"
            value={BULK_ISSUE_CONFIRMED_VALUE}
          />
          <AlertDialogHeader>
            <AlertDialogTitle>退会していない全利用者へ発行しますか？</AlertDialogTitle>
            <AlertDialogDescription>
              退会していない全員へ 1
              枚ずつ発行します。発行は取り消せません。成功後に新しく押し直すと、全員へもう 1
              枚ずつ発行されます。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
            {confirmation.summary.map(({ detail, term }) => (
              <div className="contents" key={term}>
                <dt className="text-muted-foreground">{term}</dt>
                <dd className="break-words">{detail}</dd>
              </div>
            ))}
          </dl>
          {failures.length === 0 ? null : (
            <Alert variant="destructive">
              <AlertTitle>
                {outcomeOpen ? OPEN_OUTCOME_TITLE : "一括発行できませんでした"}
              </AlertTitle>
              <AlertDescription>
                {failures.map((failure) => (
                  <p key={failure}>{failure}</p>
                ))}
              </AlertDescription>
            </Alert>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending} type="button">
              やめる
            </AlertDialogCancel>
            <BulkIssueSubmit />
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
