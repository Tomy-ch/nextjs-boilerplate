"use client";

import { useCallback, useLayoutEffect, useRef } from "react";

/**
 * 送信中に来た次の送信を捨て、応答が返るまで 1 回だけ送る。
 *
 * @remarks
 * 返す関数を `<form action>` に渡します。使いどころは [README](./README.md#operations) を参照。
 *
 * hydration の前に続けて押した送信は、ボタンを押せなくする前に順に届きます。まとめて送ると画面は
 * 最後の結果だけを受け取り、先の結果が定まらなかったことを知れません。
 *
 * @param send - 送信を始める関数。`useActionState` が返す dispatch か、呼ばれたその場でそれを呼ぶ関数。
 *   dispatch を呼ばないと `pending` が変わらず、次の送信からすべて捨てられます
 * @param pending - 送信中か。`send` が呼ぶ dispatch と同じ `useActionState` の 3 つめの値
 * @returns `<form action>` に渡す関数
 *
 * @example
 * ```tsx
 * import { useActionState } from "react";
 *
 * import { useSingleSubmission } from "@/components/use-single-submission";
 * import { type ActionState, idleActionState } from "@/model/action-state";
 *
 * type NoteAction = (previous: ActionState<null>, formData: FormData) => Promise<ActionState<null>>;
 *
 * function NoteForm({ action }: { action: NoteAction }) {
 *   const [, dispatch, pending] = useActionState(action, idleActionState());
 *   const send = useSingleSubmission(dispatch, pending);
 *
 *   return (
 *     <form action={send}>
 *       <button type="submit">送る</button>
 *     </form>
 *   );
 * }
 * ```
 */
export function useSingleSubmission(
  send: (formData: FormData) => void,
  pending: boolean,
): (formData: FormData) => void {
  const inFlight = useRef(false);

  useLayoutEffect(() => {
    if (!pending) {
      inFlight.current = false;
    }
  }, [pending]);

  return useCallback(
    (formData: FormData) => {
      if (inFlight.current) {
        return;
      }

      inFlight.current = true;
      send(formData);
    },
    [send],
  );
}
