import type { Metadata } from "next";
import { Suspense } from "react";

import { ContentContainer } from "@/components/shell/content-container/content-container";
import {
  PageHeader,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@/components/shell/page-header/page-header";
import { MYPAGE_PATH } from "@/features/account/facade/paths/paths";
import { OnboardingPageContent } from "@/features/account/onboarding/page-content";
import { OnboardingSkeleton } from "@/features/account/onboarding/ui/skeleton/skeleton";
import { requireUnregisteredUser } from "@/features/account/registration-gate";
import { toSafeReturnUrl } from "@/model/return-url";

export const metadata: Metadata = {
  title: "登録",
  description: "はじめて利用するときに、お届け先などの情報を登録します。",
  robots: { index: false, follow: false },
};

/**
 * 登録の中身。
 *
 * @remarks
 * 登録状態の判定を `Suspense` の内側に置きます。判定中は画面の外枠と待機表示を出し、
 * 登録済みの主体はフォームを描く前に戻り先へ転送します。
 */
async function OnboardingContent({
  searchParams,
}: {
  searchParams: Promise<{ returnUrl?: string }>;
}) {
  const { returnUrl } = await searchParams;
  const destination = toSafeReturnUrl(returnUrl ?? MYPAGE_PATH);

  await requireUnregisteredUser(destination);

  return <OnboardingPageContent returnUrl={destination} />;
}

/**
 * 登録（オンボーディング）。
 *
 * @remarks
 * 認証は済んでいるが利用者の記録がまだ無い主体だけが入れ、登録済みで踏んだ場合は戻り先へ送り返します
 * （`docs/spec/route/auth/onboarding/page.function.md#actor-and-ownership`）。
 *
 * 利用者向けの shell ではなく認証の器に載せます（`docs/spec/route/auth/layout.screen.md#what-it-shows`）。
 */
export default function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ returnUrl?: string }>;
}) {
  return (
    <ContentContainer className="py-8">
      <PageHeader>
        <div>
          <PageHeaderTitle>登録</PageHeaderTitle>
          <PageHeaderDescription>
            はじめての利用に必要な情報を登録します。登録が終わると、購入や購入履歴の確認ができます。
          </PageHeaderDescription>
        </div>
      </PageHeader>
      <Suspense fallback={<OnboardingSkeleton />}>
        <OnboardingContent searchParams={searchParams} />
      </Suspense>
    </ContentContainer>
  );
}
