import type { Metadata } from "next";
import { Suspense } from "react";

import { ContentContainer } from "@/components/shell/content-container/content-container";
import {
  PageHeader,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@/components/shell/page-header/page-header";
import { ProfileEditPageContent } from "@/features/account/edit/page-content";
import { ProfileEditSkeleton } from "@/features/account/edit/ui/skeleton/skeleton";
import { PROFILE_EDIT_PATH } from "@/features/account/facade/paths/paths";
import { requireRegisteredUser } from "@/features/account/registration-gate";

export const metadata: Metadata = {
  title: "プロフィール編集",
  description: "登録情報を変更できます。",
  robots: { index: false, follow: false },
};

/**
 * プロフィール編集の中身。
 */
async function ProfileEditContent() {
  await requireRegisteredUser(PROFILE_EDIT_PATH);

  return <ProfileEditPageContent />;
}

/**
 * プロフィール編集。
 *
 * @remarks
 * マイページとは独立したルートです（`docs/spec/route/shop/mypage/edit/page.screen.md`）。
 */
export default function ProfileEditPage() {
  return (
    <ContentContainer className="py-8">
      <PageHeader>
        <div>
          <PageHeaderTitle>プロフィール編集</PageHeaderTitle>
          <PageHeaderDescription>登録情報を変更できます。</PageHeaderDescription>
        </div>
      </PageHeader>
      <Suspense fallback={<ProfileEditSkeleton />}>
        <ProfileEditContent />
      </Suspense>
    </ContentContainer>
  );
}
