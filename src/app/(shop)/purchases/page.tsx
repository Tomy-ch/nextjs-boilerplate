import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentContainer } from "@/components/shell/content-container/content-container";
import {
  PageHeader,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@/components/shell/page-header/page-header";
import { requireRegisteredUser } from "@/features/account/registration-gate";
import { PURCHASE_HISTORY_PATH } from "@/features/purchases/facade/paths/paths";
import { PurchaseHistoryPageContent } from "@/features/purchases/history/page-content";
import { PurchaseHistorySkeleton } from "@/features/purchases/history/ui/skeleton/skeleton";
import type { RawSearchParams } from "@/model/search-params";

export const metadata: Metadata = {
  title: "購入履歴",
  description: "これまでの購入を、期間で絞り込みながら確認できます。",
  robots: { index: false, follow: false },
};

/**
 * 履歴の中身。
 */
async function PurchaseHistoryContent({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireRegisteredUser(PURCHASE_HISTORY_PATH);

  return <PurchaseHistoryPageContent searchParams={await searchParams} />;
}

/**
 * 購入履歴。
 *
 * @remarks
 * 確定認可をここで通します。`proxy.ts` の判定は前捌きです。
 */
export default function PurchaseHistoryPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <ContentContainer className="py-8">
      <PageHeader>
        <div>
          <PageHeaderTitle>購入履歴</PageHeaderTitle>
          <PageHeaderDescription>
            注文日時の新しい順に並んでいます。期間で絞り込めます。
          </PageHeaderDescription>
        </div>
      </PageHeader>
      <Suspense fallback={<PurchaseHistorySkeleton />}>
        <PurchaseHistoryContent searchParams={searchParams} />
      </Suspense>
    </ContentContainer>
  );
}
