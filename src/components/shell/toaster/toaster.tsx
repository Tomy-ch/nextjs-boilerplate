"use client";

import type { ReactNode } from "react";
import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

import { ToastRegion } from "./toast-region";
import {
  DEFAULT_TOAST_HOTKEY,
  DEFAULT_TOAST_POSITION,
  DEFAULT_VISIBLE_TOASTS,
  type Toast,
  type ToastHotkey,
  type ToastPatch,
  type ToastPosition,
} from "./toaster.definition";

export type {
  Toast,
  ToastAction,
  ToastPatch,
  ToastPosition,
  ToastVariant,
} from "./toaster.definition";

/** 通知の見せ方。`Toaster` と `ToastProvider` で共通する。 */
type ToastAppearance = {
  /**
   * 積む隅。
   *
   * @defaultValue {@link DEFAULT_TOAST_POSITION}
   */
  position?: ToastPosition;
  /**
   * 常に展開して並べるか。畳んだ状態では hover / focus で展開する。
   *
   * @defaultValue false
   */
  expand?: boolean;
  /**
   * 領域へ focus を移すキー操作。
   *
   * @defaultValue {@link DEFAULT_TOAST_HOTKEY}（Alt + T）
   */
  hotkey?: ToastHotkey;
  /**
   * 領域のアクセシブルな名前。
   *
   * @defaultValue "通知"
   */
  label?: string;
};

const DEFAULT_REGION_LABEL = "通知";

/**
 * redirect しない mutation の結果を、画面の隅へ重ねて知らせる横断通知。
 *
 * @remarks
 * queue は保持せず、渡された配列の先頭から `visibleToasts` 件までを並べる。追加・削除・自動で
 * 閉じた後の除去は `onDismiss` を受けた呼び出し元が行う。queue の保持ごと任せる場合は
 * {@link ToastProvider} を使う。
 *
 * 文脈内で示すべき失敗の置き換えには使わない。入力の誤りは field のエラー、操作対象の近くで
 * 説明すべき失敗は `Alert` や `FormFeedback` を使う。
 *
 * @example
 * ```tsx
 * "use client";
 *
 * import { useState } from "react";
 *
 * import { Toaster } from "@/components/shell/toaster/toaster";
 * import type { Toast } from "@/components/shell/toaster/toaster.definition";
 *
 * const [toasts, setToasts] = useState<Toast[]>([]);
 * const dismiss = (id: string) => setToasts((prev) => prev.filter((t) => t.id !== id));
 *
 * <Toaster onDismiss={dismiss} toasts={toasts} />
 * ```
 *
 * @see Storybook `Feedback/Toaster`
 */
export function Toaster({
  toasts,
  onDismiss,
  visibleToasts = DEFAULT_VISIBLE_TOASTS,
  position = DEFAULT_TOAST_POSITION,
  expand = false,
  hotkey = DEFAULT_TOAST_HOTKEY,
  label = DEFAULT_REGION_LABEL,
}: {
  /** 表示する通知の配列。先頭が最も新しい。 */
  toasts: Toast[];
  /**
   * 通知が閉じられたときに、その `id` を受け取る callback。
   * 自動で閉じた場合も呼ばれる。省略すると閉じる操作を提供しない。
   */
  onDismiss?: (id: string) => void;
  /**
   * 同時に表示する上限。
   * 超えた分は表示せず、表示中の通知が閉じると現れる。0 以下を渡すと何も表示しない。
   *
   * @defaultValue {@link DEFAULT_VISIBLE_TOASTS}
   */
  visibleToasts?: number;
} & ToastAppearance) {
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => new Set());
  const [queued, setQueued] = useState(toasts);
  const dismiss = useCallback(
    (id: string) => {
      setDismissedIds((current) => new Set(current).add(id));
      onDismiss?.(id);
    },
    [onDismiss],
  );

  // 呼び出し元が queue から外した id は、抑制対象からも落とす。
  if (queued !== toasts) {
    setQueued(toasts);
    setDismissedIds((current) => {
      const ids = new Set(toasts.map((toast) => toast.id));
      const next = new Set([...current].filter((id) => ids.has(id)));

      return next.size === current.size ? current : next;
    });
  }

  const visible = toasts
    .filter((toast) => !dismissedIds.has(toast.id))
    .slice(0, Math.max(0, visibleToasts));

  return (
    <ToastRegion
      expand={expand}
      hotkey={hotkey}
      label={label}
      onDismiss={dismiss}
      position={position}
      toasts={visible}
    />
  );
}

/** {@link useToast} が返す操作。 */
export type ToastControls = {
  /** 通知を 1 件出し、その `id` を返す。 */
  toast: (toast: Omit<Toast, "id">) => string;
  /**
   * 表示中の通知を差し替える。
   *
   * @remarks
   * 処理中の通知を完了や失敗へ変える場合に使う。すでに閉じられた `id` を渡しても何も起きない。
   */
  update: (id: string, patch: ToastPatch) => void;
  /** `id` を指定して通知を取り除く。 */
  dismiss: (id: string) => void;
  /** 現在の同時表示上限。 */
  visibleToasts: number;
  /**
   * 同時表示上限を変える。
   *
   * @remarks
   * 一時的に広げた場合は、その画面を離れるときに元へ戻すのは呼び出し元の責務である。
   * 戻さないと、以後すべての画面がその上限で表示され続ける。既定値は
   * {@link DEFAULT_VISIBLE_TOASTS}。
   */
  setVisibleToasts: (visibleToasts: number) => void;
};

const ToastContext = createContext<ToastControls | undefined>(undefined);

/**
 * 通知 queue を保持し、配下のどこからでも通知を出せるようにする Provider。
 *
 * @remarks
 * これを置くと、通知を出す側は queue の state も dismiss の配線も持たなくてよくなる。
 * root layout から一度だけ mount する。二重に置くと queue が分かれ、上限の意味が失われる。
 *
 * Provider 自身が `Toaster` を描画するため、`Toaster` を別途置く必要はない。
 *
 * @example
 * ```tsx
 * import { ToastProvider, useToast } from "@/components/shell/toaster/toaster";
 *
 * // app/layout.tsx
 * <ToastProvider>{children}</ToastProvider>
 *
 * // 任意の Client Component
 * const { toast } = useToast();
 * toast({ title: "保存しました", duration: 5000 });
 * ```
 *
 * @see Storybook `Feedback/Toaster`
 */
export function ToastProvider({
  children,
  defaultVisibleToasts = DEFAULT_VISIBLE_TOASTS,
  position = DEFAULT_TOAST_POSITION,
  expand = false,
  hotkey = DEFAULT_TOAST_HOTKEY,
  label = DEFAULT_REGION_LABEL,
}: {
  /** 通知を出せる範囲。 */
  children?: ReactNode;
  /**
   * 同時に表示する上限の初期値。以後は `useToast()` の `setVisibleToasts` で変えられる。
   *
   * @defaultValue {@link DEFAULT_VISIBLE_TOASTS}
   */
  defaultVisibleToasts?: number;
} & ToastAppearance) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [visibleToasts, setVisibleToasts] = useState(defaultVisibleToasts);
  const nextIdRef = useRef(0);

  const dismiss = useCallback((id: string) => {
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback<ToastControls["toast"]>((next) => {
    nextIdRef.current += 1;
    const id = `toast-${nextIdRef.current}`;
    setToasts((current) => [{ ...next, id }, ...current]);
    return id;
  }, []);

  const update = useCallback<ToastControls["update"]>((id, patch) => {
    setToasts((current) =>
      current.map((item) => (item.id === id ? { ...item, ...patch, id } : item)),
    );
  }, []);

  const controls = useMemo<ToastControls>(
    () => ({ dismiss, setVisibleToasts, toast, update, visibleToasts }),
    [dismiss, toast, update, visibleToasts],
  );

  return (
    <ToastContext.Provider value={controls}>
      {children}
      <Toaster
        expand={expand}
        hotkey={hotkey}
        label={label}
        onDismiss={dismiss}
        position={position}
        toasts={toasts}
        visibleToasts={visibleToasts}
      />
    </ToastContext.Provider>
  );
}

/**
 * 配下から通知を出すための操作を取り出す。
 *
 * @remarks
 * 通知は Provider が保持する queue へ入るため、呼び出し側は表示位置も閉じる操作も知らなくてよい。
 *
 * @returns 通知を出す・差し替える・取り除く操作と、同時表示上限の読み書き。
 * @throws Provider の外で呼ばれた場合。
 */
export function useToast(): ToastControls {
  const controls = useContext(ToastContext);
  if (controls === undefined) {
    throw new Error("useToast は ToastProvider の内側で呼ぶ必要があります。");
  }
  return controls;
}
