import { Separator } from "@/components/design-system/display/separator/separator";
import type { PurchaseHistoryPage } from "@/model/purchase/purchase";
import type { PurchaseSummary, UserProfile } from "@/model/user/user";
import { withScreenSpan } from "@/observability/render-span";
import { MypageActionRow } from "./ui/action-row/action-row";
import { MypageCouponsLink } from "./ui/coupons-link/coupons-link";
import { ProfileCard } from "./ui/profile-card/profile-card";
import { PurchaseSummaryCard } from "./ui/purchase-summary-card/purchase-summary-card";

type MypageViewProps = {
  readonly profile: UserProfile;
  readonly summary: PurchaseSummary;
  readonly purchases: PurchaseHistoryPage;
};

/**
 * 読むための 2 枚を段に並べ、操作を区切りの下へ落とすマイページの器。
 *
 * @remarks
 * 段は 2 列を上限にします。幅ごとの並びと理由は
 * `docs/spec/route/shop/mypage/page.screen.md#responsive-layout`。
 */
export const MypageView = withScreenSpan(
  "features/account/mypage/view",
  ({ profile, purchases, summary }: MypageViewProps) => {
    return (
      <div className="flex flex-col gap-8">
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <ProfileCard profile={profile} />
          <PurchaseSummaryCard purchases={purchases} summary={summary} />
        </div>
        <MypageCouponsLink />
        <Separator />
        <MypageActionRow />
      </div>
    );
  },
);
