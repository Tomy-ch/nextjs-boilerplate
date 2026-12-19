import { Suspense } from "react";

import { AdminUserCouponNewBreadcrumbContent } from "@/features/admin/users/coupon-new/breadcrumb-content";
import { toUserId } from "@/model/user/user";

/** 利用者 1 人にクーポンを発行する画面の slot。 */
export default function AdminUserCouponNewBreadcrumb({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <AdminUserCouponNewBreadcrumbData params={params} />
    </Suspense>
  );
}

/** クーポン発行画面の階層を、`params` を解いてから描く。 */
async function AdminUserCouponNewBreadcrumbData({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  return <AdminUserCouponNewBreadcrumbContent id={toUserId(id)} />;
}
