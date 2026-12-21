"use client";

import type { ReactNode } from "react";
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
import { AlertTriangleIcon, CircleXIcon } from "@/components/icon";

/**
 * {@link ApiErrorAlert} と {@link ApiErrorDialog} が表示できる形へ正規化した API 失敗。
 *
 * @remarks
 * この型は表示に必要な値だけを運び、利用者へ見せられない情報は含めない。
 */
export type ApiError = {
  /**
   * 失敗の発生場所。`client` は 4xx 相当、`server` は 5xx 相当、`network` は到達不能を表す。
   * `stale` は画面と配信の版が揃っていないことによる失敗で、**送り直しでは変わらない**。
   */
  kind: "client" | "server" | "network" | "stale";
  /** 利用者へ表示する安全なメッセージ。raw response は渡さない。 */
  message: string;
  /** サポート照会用の不透明な識別子。token や個人情報は含めない。 */
  requestId?: string;
  /** 呼び出し側が再試行導線を提供できる場合に true。 */
  retryable?: boolean;
  /** 再試行可能になるまでの秒数。429 などで API が返した値を渡す。 */
  retryAfter?: number;
};

/**
 * 失敗の発生場所に対応する見出しを返す。
 *
 * @param kind - 失敗の発生場所。
 * @returns 見出しとして表示する文言。
 */
function getTitle(kind: ApiError["kind"]) {
  if (kind === "client") return "入力を確認してください";
  if (kind === "network") return "通信を確認してください";
  if (kind === "stale") return "表示が新しくなりました";
  return "処理に失敗しました";
}

/** 失敗の発生場所に対応するアイコン。 */
function ErrorIcon({ kind }: { kind: ApiError["kind"] }) {
  return kind === "client" || kind === "stale" ? (
    <AlertTriangleIcon aria-hidden="true" />
  ) : (
    <CircleXIcon aria-hidden="true" />
  );
}

/**
 * 押したときに起きることを、ボタンの文言にする。
 *
 * @remarks
 * 版が揃っていない失敗で「再試行」と出すと、同じ識別子で送り直す操作に読めます。起きるのは
 * 読み込み直しなので、そう書きます。
 *
 * @param kind - 失敗の発生場所。
 * @param pending - 実行中か。
 * @returns ボタンに出す文言。
 */
function retryLabel(kind: ApiError["kind"], pending: boolean): string {
  if (kind === "stale") return pending ? "読み込み直し中…" : "読み込み直す";

  return pending ? "再試行中…" : "再試行";
}

/**
 * client-side API failure を文脈内へ表示する Alert。
 *
 * @remarks
 * 再試行といったブラウザ側の操作を扱う Client Component。Server Component からは `error` を
 * シリアライズ可能な値として渡し、`onRetry` は client 側の shell で接続する。
 *
 * @see Storybook `Feedback/ApiErrorFeedback`
 */
export function ApiErrorAlert({
  children,
  error,
  onRetry,
  retryPending = false,
}: {
  /** 認証・遷移など feature 固有の補助操作。 */
  children?: ReactNode;
  /** 表示する API 失敗。 */
  error: ApiError;
  /** 再試行の実行。渡さないと再試行ボタンを出さない。 */
  onRetry?: () => void;
  /**
   * 再試行処理中はボタンを無効化する。
   *
   * @defaultValue false
   */
  retryPending?: boolean;
}) {
  return (
    <Alert variant={error.kind === "client" || error.kind === "stale" ? "warning" : "destructive"}>
      <ErrorIcon kind={error.kind} />
      <AlertTitle>{getTitle(error.kind)}</AlertTitle>
      <AlertDescription>
        {error.message}
        {error.requestId === undefined ? null : <p>リクエスト ID: {error.requestId}</p>}
        {error.retryAfter === undefined ? null : (
          <span>再試行可能まで約 {error.retryAfter} 秒</span>
        )}
        {error.retryable && onRetry !== undefined ? (
          <Button disabled={retryPending} onClick={onRetry} type="button">
            {retryLabel(error.kind, retryPending)}
          </Button>
        ) : null}
        {children}
      </AlertDescription>
    </Alert>
  );
}

/**
 * 操作継続を止める client-side API failure dialog。
 *
 * @remarks
 * 開閉・再試行といったブラウザ側の操作を扱う Client Component。Server Component からは `error` を
 * シリアライズ可能な値として渡し、`onRetry` と `onOpenChange` は client 側の shell で接続する。
 *
 * @see Storybook `Feedback/ApiErrorFeedback`
 */
export function ApiErrorDialog({
  children,
  error,
  onRetry,
  open,
  onOpenChange,
  retryPending = false,
}: {
  /** 認証・遷移など feature 固有の補助操作。 */
  children?: ReactNode;
  /** 表示する API 失敗。 */
  error: ApiError;
  /** 再試行の実行。渡さないと再試行ボタンを出さない。 */
  onRetry?: () => void;
  /** dialog を開いているか。 */
  open: boolean;
  /** dialog の開閉の要求を受け取る。 */
  onOpenChange: (open: boolean) => void;
  /**
   * 再試行処理中はボタンを無効化する。
   *
   * @defaultValue false
   */
  retryPending?: boolean;
}) {
  return (
    <AlertDialog onOpenChange={onOpenChange} open={open}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <ErrorIcon kind={error.kind} />
          <AlertDialogTitle>{getTitle(error.kind)}</AlertDialogTitle>
          <AlertDialogDescription>
            {error.message}
            {error.requestId === undefined ? null : <span>リクエスト ID: {error.requestId}</span>}
            {error.retryAfter === undefined ? null : (
              <span>再試行可能まで約 {error.retryAfter} 秒</span>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>閉じる</AlertDialogCancel>
          {error.retryable && onRetry !== undefined ? (
            <Button disabled={retryPending} onClick={onRetry} type="button">
              {retryLabel(error.kind, retryPending)}
            </Button>
          ) : null}
          {children}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
