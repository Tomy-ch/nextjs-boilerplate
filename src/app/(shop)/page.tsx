import type { Metadata } from "next";
import { Suspense } from "react";

import { ContentContainer } from "@/components/shell/content-container/content-container";
import {
  PageHeader,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@/components/shell/page-header/page-header";
import { HomeCategoriesContent } from "@/features/home/categories-content";
import { HomePageContent } from "@/features/home/page-content";
import { SampleNotice } from "@/features/home/ui/sample-notice/sample-notice";
import { HomeSkeleton } from "@/features/home/ui/skeleton/skeleton";

export const metadata: Metadata = {
  title: "トップ",
  description: "新着商品と売れ筋ランキング、カテゴリから商品を探せます。",
  alternates: { canonical: "/" },
};

/**
 * トップ。
 *
 * @remarks
 * 断り書きは見出しより前、`Suspense` は 1 つだけ、分類はその外に置きます
 * （[categories-content.tsx](../../features/home/categories-content.tsx)）。理由は
 * `docs/spec/route/shop/page.function.md#fetching`。
 */
export default function HomePage() {
  return (
    <ContentContainer className="py-8">
      <SampleNotice />
      <PageHeader>
        <div>
          <PageHeaderTitle>ようこそ</PageHeaderTitle>
          <PageHeaderDescription>
            新着商品と売れ筋ランキング、カテゴリから商品を探せます。
          </PageHeaderDescription>
        </div>
      </PageHeader>
      <div className="space-y-10 py-4">
        <Suspense fallback={<HomeSkeleton />}>
          <HomePageContent />
        </Suspense>
        <HomeCategoriesContent />
      </div>
    </ContentContainer>
  );
}
