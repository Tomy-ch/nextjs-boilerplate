import { Suspense } from "react";

import { AdminProductEditBreadcrumbContent } from "@/features/admin/products/edit/breadcrumb-content";
import { toProductId } from "@/model/product/product";

/** 商品を編集する画面の slot。 */
export default function AdminProductEditBreadcrumb({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <AdminProductEditBreadcrumbData params={params} />
    </Suspense>
  );
}

/** 編集画面の階層を、`params` を解いてから描く。 */
async function AdminProductEditBreadcrumbData({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  return <AdminProductEditBreadcrumbContent id={toProductId(id)} />;
}
