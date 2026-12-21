import { getMyInquiryHistory } from "@/adapters/server/api/inquiries";
import { withScreenSpan } from "@/observability/render-span";

import { InquiryThreadView } from "./view";

/**
 * 取得と組み立て。
 *
 * @remarks
 * **1 ページだけ取り**、応答が返す位置をそのまま購読の開始位置にします
 * （[機能要件](../../../../docs/spec/route/shop/mypage/inquiry/page.function.md)）。
 */
export const InquiryThreadPageContent = withScreenSpan(
  "features/inquiry/thread/page-content",
  async () => {
    return <InquiryThreadView history={await getMyInquiryHistory()} />;
  },
);
