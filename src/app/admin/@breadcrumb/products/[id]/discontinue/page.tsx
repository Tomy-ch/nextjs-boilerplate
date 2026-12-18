import { Suspense } from "react";

import { AdminProductDiscontinueBreadcrumbContent } from "@/features/admin/products/discontinue/breadcrumb-content";
import { toProductId } from "@/model/product/product";

/** 商品を廃番にする画面の slot。 */
export default function AdminProductDiscontinueBreadcrumb({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <AdminProductDiscontinueBreadcrumbData params={params} />
    </Suspense>
  );
}

/** 廃番画面の階層を、`params` を解いてから描く。 */
async function AdminProductDiscontinueBreadcrumbData({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return <AdminProductDiscontinueBreadcrumbContent id={toProductId(id)} />;
}
