import Link from "next/link";

import { ContentContainer } from "@/components/shell/content-container/content-container";
import { getDefaultErrorMeta } from "@/errors/error-catalog";
import { ErrorKind } from "@/errors/error-kind";
import { PURCHASE_HISTORY_PATH } from "@/features/purchases/facade/paths/paths";

/**
 * 購入履歴の not-found 境界。
 *
 * @remarks
 * 詳細で購入が見つからなかったときもここが受けます。他人の購入と存在しない購入は区別しません
 * （同層の README の "Conventions for Failure and Absence Surfaces"）。
 */
export default function PurchaseHistoryNotFound() {
  return (
    <ContentContainer className="flex flex-col items-start gap-4 py-8">
      <h1 className="font-emphasis text-xl">{getDefaultErrorMeta(ErrorKind.NOT_FOUND).message}</h1>
      <Link className="underline" href={PURCHASE_HISTORY_PATH}>
        購入履歴へ戻る
      </Link>
    </ContentContainer>
  );
}
