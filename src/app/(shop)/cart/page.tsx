import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentContainer } from "@/components/shell/content-container/content-container";
import {
  PageHeader,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@/components/shell/page-header/page-header";
import { CartPageContent } from "@/features/cart/page-content";
import { CartSkeleton } from "@/features/cart/ui/skeleton/skeleton";

export const metadata: Metadata = {
  title: "カート",
  description: "カートに入れた商品の数量を変えたり、取り除いたりできます。",
  robots: { index: false, follow: false },
};

/**
 * カート。
 *
 * @remarks
 * 認証を要しません（`docs/spec/route/shop/cart/page.function.md#actor-and-ownership`）。
 *
 * **待機表示は 1 つだけ置きます。** 見出しは殻に残し、中身だけを穴へ落とします。境界を割ると画面が
 * 二度継ぎ足され、読み始めた位置が動きます。外枠と取得を共有する点は同 `#fetching`。
 */
export default function CartPage() {
  return (
    <ContentContainer className="py-8">
      <PageHeader>
        <div>
          <PageHeaderTitle>カート</PageHeaderTitle>
          <PageHeaderDescription>
            買えない明細や値の変わった明細は、その行に理由を添えています。
          </PageHeaderDescription>
        </div>
      </PageHeader>
      <Suspense fallback={<CartSkeleton />}>
        <CartPageContent />
      </Suspense>
    </ContentContainer>
  );
}
