import { Suspense } from "react";

import { AdminProductStockBreadcrumbContent } from "@/features/admin/products/stock/breadcrumb-content";
import { toProductId } from "@/model/product/product";

/** 在庫を補充する画面の slot。 */
export default function AdminProductStockBreadcrumb({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <AdminProductStockBreadcrumbData params={params} />
    </Suspense>
  );
}

/** 在庫補充画面の階層を、`params` を解いてから描く。 */
async function AdminProductStockBreadcrumbData({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  return <AdminProductStockBreadcrumbContent id={toProductId(id)} />;
}
