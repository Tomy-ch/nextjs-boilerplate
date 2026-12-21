import type { Metadata } from "next";
import { Suspense } from "react";

import { ContentContainer } from "@/components/shell/content-container/content-container";
import { requireRegisteredUser } from "@/features/account/registration-gate";
import { INQUIRY_PATH } from "@/features/inquiry/facade/paths/paths";
import { InquiryThreadPageContent } from "@/features/inquiry/thread/page-content";
import { InquiryThreadSkeleton } from "@/features/inquiry/thread/ui/skeleton/skeleton";

export const metadata: Metadata = {
  title: "お問い合わせ",
  description: "サポートとやり取りできます。",
  robots: { index: false, follow: false },
};

/**
 * 問い合わせの中身。
 *
 * @remarks
 * 登録済みかの判定を穴の内側で行う理由は `src/app/README.md`（Static Shell and Dynamic Hole Pattern）。
 */
async function InquiryContent() {
  await requireRegisteredUser(INQUIRY_PATH);

  return <InquiryThreadPageContent />;
}

/**
 * お問い合わせ。
 *
 * @remarks
 * **見出しを置きません。** 理由は `docs/spec/route/shop/mypage/inquiry/page.screen.md`。
 *
 * 確定認可をここで通します。`proxy.ts` の判定は前捌きです。
 */
export default function InquiryPage() {
  return (
    <ContentContainer className="py-4">
      <Suspense fallback={<InquiryThreadSkeleton />}>
        <InquiryContent />
      </Suspense>
    </ContentContainer>
  );
}
