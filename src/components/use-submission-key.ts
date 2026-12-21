"use client";

import { useState } from "react";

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

/** {@link useSubmissionKey} が返すもの。 */
export type SubmissionKey = {
  /** 次の送信に載せる冪等キー。 */
  readonly idempotencyKey: string;
  /** 直前の送信の結果が定まっていないか。true のあいだ、送信の中身を形づくる入力を変えさせない。 */
  readonly outcomeOpen: boolean;
  readonly startNewSubmission: () => void;
};

/**
 * 送信 1 回ぶんの冪等キーを持ち、応答が送信を確定させたら作り直す。
 *
 * @remarks
 * 鍵はこの hook を呼ぶ画面が mount したときに作ります。フォームでの持ち方は [README](./README.md#operations) を参照。
 *
 * @param state - 直近の送信が返した結果
 * @returns 次の送信に載せる鍵と、直前の送信の結果が定まっていないか
 *
 * @example
 * ```tsx
 * import { useSubmissionKey } from "@/components/use-submission-key";
 * import type { ActionState } from "@/model/action-state";
 * import { IDEMPOTENCY_KEY_FIELD } from "@/model/idempotency-key";
 *
 * function SubmissionFields({ state }: { state: ActionState<unknown> }) {
 *   const { idempotencyKey, outcomeOpen } = useSubmissionKey(state, { conflict: "in-progress" });
 *   return (
 *     <>
 *       <input name={IDEMPOTENCY_KEY_FIELD} type="hidden" value={idempotencyKey} />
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
  const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey);
  const [seenState, setSeenState] = useState(state);
  const [discardedState, setDiscardedState] = useState<ActionState<unknown> | null>(null);

  if (seenState !== state) {
    setSeenState(state);

    if (settlesSubmission(state, conflict)) {
      setIdempotencyKey(newIdempotencyKey());
    }
  }

  return {
    idempotencyKey,
    outcomeOpen: discardedState !== state && leavesOutcomeOpen(state, conflict),
    startNewSubmission: () => {
      setDiscardedState(state);
      setIdempotencyKey(newIdempotencyKey());
    },
  };
}
