"use client";

import { useEffect } from "react";

/** {@link UnloadGuard} の props。 */
export type UnloadGuardProps = {
  /** 離脱を確認するか。未保存の変更があるあいだ `true` にする。 */
  when: boolean;
};

/**
 * 未保存のまま画面を離れようとしたときに、ブラウザへ標準の確認ダイアログを要求する。
 *
 * @remarks
 * `when` が真のあいだだけ `beforeunload` を登録し、イベントが届いたら既定の動作を取り消します。
 * 対象となる遷移とブラウザ側の表示条件は [README](README.md) に記載します。
 *
 * 未保存かどうかの判定、保存処理、フォームの値は持たない。呼び出し元が `when` として渡す。
 *
 * @example
 * ```tsx
 * <UnloadGuard when={isDirty} />
 * ```
 *
 * @see Storybook `Navigation/UnloadGuard`
 */
export function UnloadGuard({ when }: UnloadGuardProps) {
  useEffect(() => {
    if (!when) return;

    /**
     * ブラウザへ標準の離脱確認を要求する。
     *
     * @param event - `beforeunload`。
     */
    const confirmUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };

    window.addEventListener("beforeunload", confirmUnload);

    return () => window.removeEventListener("beforeunload", confirmUnload);
  }, [when]);

  return null;
}
