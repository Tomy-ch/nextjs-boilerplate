"use client";

import { type SubmitEvent, useCallback, useState } from "react";

/** {@link useEmptyGuard} が返す、空のまま送らせないための組。 */
export type EmptyGuard = {
  /** 空のまま送ろうとしたときに出す文言。出していなければ `null`。 */
  readonly error: string | null;
  /** 文言を消す。入力が変わったときに呼ぶ。 */
  readonly clear: () => void;
  /** `form` の `onSubmit` に渡す。空白だけの入力なら送らずに文言を出す。 */
  readonly refuseEmpty: (event: SubmitEvent<HTMLFormElement>) => void;
};

/**
 * 必須の欄が空のまま送られないようにする。
 *
 * @remarks
 * 送信操作を有効にしたままにし、返された文言を欄に関連付けてください（[README](./README.md#operations)）。
 * Server Action 側でも入力を検証してください。
 *
 * @param value - いまの入力
 * @param message - 空のまま送ろうとしたときの文言
 * @returns 文言・消し方・`onSubmit` の組
 *
 * @example
 * ```tsx
 * import { type ChangeEvent, useId, useState } from "react";
 *
 * import { useEmptyGuard } from "@/components/use-empty-guard";
 *
 * function NoteForm({ action }: { action: (formData: FormData) => void }) {
 *   const [note, setNote] = useState("");
 *   const guard = useEmptyGuard(note, "メモを入力してください。");
 *   const noteId = useId();
 *
 *   return (
 *     <form action={action} onSubmit={guard.refuseEmpty}>
 *       <label htmlFor={noteId}>メモ</label>
 *       <textarea
 *         aria-describedby={guard.error === null ? undefined : `${noteId}-error`}
 *         aria-invalid={guard.error === null ? undefined : true}
 *         id={noteId}
 *         name="note"
 *         onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
 *           setNote(event.target.value);
 *           guard.clear();
 *         }}
 *         value={note}
 *       />
 *       {guard.error === null ? null : <p id={`${noteId}-error`}>{guard.error}</p>}
 *       <button type="submit">送る</button>
 *     </form>
 *   );
 * }
 * ```
 */
export function useEmptyGuard(value: string, message: string): EmptyGuard {
  const [error, setError] = useState<string | null>(null);

  const clear = useCallback(() => {
    setError(null);
  }, []);

  const refuseEmpty = useCallback(
    (event: SubmitEvent<HTMLFormElement>) => {
      if (value.trim() === "") {
        event.preventDefault();
        setError(message);
      }
    },
    [message, value],
  );

  return { error, clear, refuseEmpty };
}
