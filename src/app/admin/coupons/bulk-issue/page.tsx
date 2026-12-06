import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentContainer } from "@/components/shell/content-container/content-container";
import {
  PageHeader,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@/components/shell/page-header/page-header";
import { BulkIssuePageContent } from "@/features/admin/coupons/bulk-issue/page-content";
import { BulkIssueSkeleton } from "@/features/admin/coupons/bulk-issue/ui/skeleton/skeleton";
import { bulkIssueCouponsAction } from "../actions";

export const metadata: Metadata = {
  title: "クーポン一括発行",
  robots: { index: false, follow: false },
};

export default function AdminBulkIssuePage() {
  return (
    <ContentContainer className="py-8">
      <PageHeader>
        <div>
          <PageHeaderTitle>クーポン一括発行</PageHeaderTitle>
          <PageHeaderDescription>
            退会していない全利用者へ、同じ内容の販促クーポンを発行します。
          </PageHeaderDescription>
        </div>
      </PageHeader>
      <Suspense fallback={<BulkIssueSkeleton />}>
        <BulkIssuePageContent issueAction={bulkIssueCouponsAction} />
      </Suspense>
    </ContentContainer>
  );
}
