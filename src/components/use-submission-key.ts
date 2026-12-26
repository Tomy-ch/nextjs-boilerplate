"use client";

import { type RefCallback, useCallback, useState } from "react";

import { ErrorKind } from "@/errors/error-kind";
import type { ActionState } from "@/model/action-state";
import {
  type ConflictMeaning,
  leavesOutcomeOpen,
  newIdempotencyKey,
  settlesSubmission,
} from "@/model/idempotency-key";

/** {@link useSubmissionKey} の任意の指定。 */
export type SubmissionKeyOptions = {
  /**
   * 送信先が競合（409）を何に充てているか。
   *
   * @defaultValue "state-conflict"
   */
  readonly conflict?: ConflictMeaning;
};

/** いまの鍵で送った送信の結果が、どこまで定まったか。 */
type SubmissionOutcome =
  | { readonly outcomeOpen: false; readonly conflictOpen: false }
  | {
      /** この鍵で送った送信に、結果の定まらないものが残っているか。true のあいだ、送信の中身を形づくる入力を変えさせない。 */
      readonly outcomeOpen: true;
      /** 結果の定まらない競合（409）が、直前の送信の結果か。 */
      readonly conflictOpen: boolean;
    };

/** {@link useSubmissionKey} が返すもの。 */
export type SubmissionKey = SubmissionOutcome & {
  /** 次の送信に載せる冪等キー。 */
  readonly idempotencyKey: string;
  /** 冪等キーを載せる隠し項目に付ける ref。つながったときに欄に載っている鍵を、この hook の鍵にする。 */
  readonly keyRef: RefCallback<HTMLInputElement>;
  /** 前の送信の続きをやめ、次を新しい鍵の初回の送信にする。前の送信が成立していれば、二重の操作になり得る。 */
  readonly startNewSubmission: () => void;
};

/**
 * 送信 1 回ぶんの冪等キーを持ち、応答が送信を確定させたら作り直す。
 *
 * @remarks
 * 鍵はこの hook を呼ぶ画面が mount したときに作ります。サーバーが描いた画面では、`keyRef` が
 * つながったときに隠し項目に載っている鍵へ替え、HTML の鍵を引き継ぎます。フォームでの持ち方は [README](./README.md#operations) を参照。
 *
 * 結果の定まらない送信は、応答がその鍵の送信を確定させるか、`startNewSubmission` を呼ぶまで残ります。
 * あいだに分類を持たない失敗が返っても消えません。
 *
 * @param state - 直近の送信が返した結果
 * @returns 次の送信に載せる鍵と、隠し項目に付ける ref、その鍵の送信の結果が定まっていないか、送信をやり直す操作
 *
 * @example
 * ```tsx
 * import { useSubmissionKey } from "@/components/use-submission-key";
 * import type { ActionState } from "@/model/action-state";
 * import { IDEMPOTENCY_KEY_FIELD } from "@/model/idempotency-key";
 *
 * function SubmissionFields({ state }: { state: ActionState<unknown> }) {
 *   const { idempotencyKey, keyRef, outcomeOpen } = useSubmissionKey(state, { conflict: "in-progress" });
 *   return (
 *     <>
 *       <input name={IDEMPOTENCY_KEY_FIELD} ref={keyRef} type="hidden" value={idempotencyKey} />
 *       <label>
 *         メモ
 *         <textarea name="note" readOnly={outcomeOpen} />
 *       </label>
 *     </>
 *   );
 * }
 * ```
 */
export function useSubmissionKey(
  state: ActionState<unknown>,
  { conflict = "state-conflict" }: SubmissionKeyOptions = {},
): SubmissionKey {
  const [submission, setSubmission] = useState(() => ({
    idempotencyKey: newIdempotencyKey(),
    outcomeOpen: leavesOutcomeOpen(state, conflict),
    seenState: state,
  }));
  const keyRef = useCallback((field: HTMLInputElement | null) => {
    if (field === null) {
      return;
    }

    const served = field.value;
    setSubmission((previous) =>
      previous.idempotencyKey === served ? previous : { ...previous, idempotencyKey: served },
    );
  }, []);
  let current = submission;

  if (submission.seenState !== state) {
    const resent = submission.outcomeOpen;
    const settled = settlesSubmission(state, conflict, resent);

    current = {
      idempotencyKey: settled ? newIdempotencyKey() : submission.idempotencyKey,
      outcomeOpen: !settled && (resent || leavesOutcomeOpen(state, conflict, resent)),
      seenState: state,
    };
    setSubmission(current);
  }

  const { idempotencyKey, outcomeOpen } = current;

  return {
    idempotencyKey,
    keyRef,
    ...(outcomeOpen
      ? {
          outcomeOpen,
          conflictOpen: state.status === "error" && state.kind === ErrorKind.CONFLICT,
        }
      : { outcomeOpen, conflictOpen: false }),
    startNewSubmission: () => {
      setSubmission({
        idempotencyKey: newIdempotencyKey(),
        outcomeOpen: false,
        seenState: state,
      });
    },
  };
}
