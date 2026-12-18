import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentContainer } from "@/components/shell/content-container/content-container";
import {
  PageHeader,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@/components/shell/page-header/page-header";
import { CheckoutCompletePageContent } from "@/features/checkout/complete/page-content";
import { CheckoutCompleteSkeleton } from "@/features/checkout/complete/ui/skeleton/skeleton";
import type { RawSearchParams } from "@/model/search-params";

export const metadata: Metadata = {
  title: "購入完了",
  description: "確定した注文の控えと内訳を確認できます。",
  robots: { index: false, follow: false },
};

/**
 * 控えの中身。
 */
async function CheckoutCompleteContent({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return <CheckoutCompletePageContent searchParams={await searchParams} />;
}

/**
 * 購入完了。取得を待たず、殻と待機表示だけを先に配る route segment。
 */
export default function CheckoutCompletePage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <ContentContainer className="py-8">
      <PageHeader>
        <div>
          <PageHeaderTitle>購入完了</PageHeaderTitle>
          <PageHeaderDescription>
            ご注文を承りました。控えは後からも確認できます。
          </PageHeaderDescription>
        </div>
      </PageHeader>
      <Suspense fallback={<CheckoutCompleteSkeleton />}>
        <CheckoutCompleteContent searchParams={searchParams} />
      </Suspense>
    </ContentContainer>
  );
}
