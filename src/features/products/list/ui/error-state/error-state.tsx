"use client";

import { Button } from "@/components/design-system/action/button/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/design-system/status/alert/alert";

/** `ProductListError` の props。 */
export type ProductListErrorProps = {
  /** 表示する文言。境界で正規化済みのものを渡す。 */
  message: string;
  /** サーバログとの突合に使う識別子。 */
  digest?: string;
  /** 押したときの処理。境界が再描画または再読み込みを指定する。 */
  onRetry: () => void;
};

/**
 * 商品一覧または詳細の取得に失敗したときの表示。
 *
 * @remarks
 * 画面へ出す文言と再試行の処理は、呼び出し元のエラー境界が渡します。
 * `digest` を受け取ったときだけ、ログとの突合に使える問い合わせ番号を表示します。
 */
export function ProductListError({ message, digest, onRetry }: ProductListErrorProps) {
  return (
    <Alert variant="destructive">
      <AlertTitle>商品を取得できませんでした</AlertTitle>
      <AlertDescription className="space-y-3">
        <p>{message}</p>
        {digest === undefined ? null : (
          <p className="text-xs">
            問い合わせ番号: <code>{digest}</code>
          </p>
        )}
        <Button variant="outline" size="sm" onClick={onRetry}>
          再試行
        </Button>
      </AlertDescription>
    </Alert>
  );
}
