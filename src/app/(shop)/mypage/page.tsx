import type { Metadata } from "next";
import { Suspense } from "react";

import { ContentContainer } from "@/components/shell/content-container/content-container";
import {
  PageHeader,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@/components/shell/page-header/page-header";
import { MYPAGE_PATH } from "@/features/account/facade/paths/paths";
import { MypagePageContent } from "@/features/account/mypage/page-content";
import { MypageSkeleton } from "@/features/account/mypage/ui/skeleton/skeleton";
import { requireRegisteredUser } from "@/features/account/registration-gate";

export const metadata: Metadata = {
  title: "マイページ",
  description: "登録情報と購入の集計を確認できます。",
  robots: { index: false, follow: false },
};

/**
 * マイページの中身。
 */
async function MypageContent() {
  await requireRegisteredUser(MYPAGE_PATH);

  return <MypagePageContent />;
}

/**
 * マイページ。
 *
 * @remarks
 * 確定認可をここで通します。`proxy.ts` の判定は前捌きです。
 */
export default function MypagePage() {
  return (
    <ContentContainer className="py-8">
      <PageHeader>
        <div>
          <PageHeaderTitle>マイページ</PageHeaderTitle>
          <PageHeaderDescription>登録情報と購入の集計を確認できます。</PageHeaderDescription>
        </div>
      </PageHeader>
      <Suspense fallback={<MypageSkeleton />}>
        <MypageContent />
      </Suspense>
    </ContentContainer>
  );
}
