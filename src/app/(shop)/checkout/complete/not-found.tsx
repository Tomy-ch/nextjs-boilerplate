import Link from "next/link";

import { ContentContainer } from "@/components/shell/content-container/content-container";
import { getDefaultErrorMeta } from "@/errors/error-catalog";
import { ErrorKind } from "@/errors/error-kind";
import { PURCHASE_HISTORY_PATH } from "@/features/purchases/facade/paths/paths";

/**
 * 購入完了の not-found 境界。
 *
 * @remarks
 * ここへ来るのは、指し先の無い URL で開かれたときと、他人の購入を指していたときで、両者を区別
 * しません（同層の README の "Conventions for Failure and Absence Surfaces"）。
 */
export default function CheckoutCompleteNotFound() {
  return (
    <ContentContainer className="flex flex-col items-start gap-4 py-8">
      <h1 className="font-emphasis text-xl">{getDefaultErrorMeta(ErrorKind.NOT_FOUND).message}</h1>
      <Link className="underline" href={PURCHASE_HISTORY_PATH}>
        購入の控えを見る
      </Link>
    </ContentContainer>
  );
}
