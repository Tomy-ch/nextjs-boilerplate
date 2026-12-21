"use client";

import { ContentContainer } from "@/components/shell/content-container/content-container";
import { getDefaultErrorMeta } from "@/errors/error-catalog";
import { ErrorKind } from "@/errors/error-kind";
import { ProductListError } from "@/features/products/list/ui/error-state/error-state";

/**
 * 商品詳細の error 境界。
 *
 * @remarks
 * 置く理由と、文言をここで組み立てない理由は、同層の README の
 * "Conventions for Failure and Absence Surfaces" が持ちます。
 */
export default function ProductDetailError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ContentContainer className="py-8">
      <ProductListError
        message={getDefaultErrorMeta(ErrorKind.INTERNAL).message}
        digest={error.digest}
        onRetry={reset}
      />
    </ContentContainer>
  );
}
