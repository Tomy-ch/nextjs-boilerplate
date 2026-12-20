import { getMyPurchases } from "@/adapters/server/api/purchases";
import { getMyProfile, getMyPurchaseSummary } from "@/adapters/server/api/users";
import { withScreenSpan } from "@/observability/render-span";
import { MypageView } from "./view";

/**
 * 履歴のダイアログへ渡す件数。ダイアログはページ送りを持たず、続きは購入履歴の画面が扱う。
 */
const HISTORY_PAGE_SIZE = 50;

/**
 * マイページの取得と組み立て。
 *
 * @remarks
 * 履歴は dialog を開く前に取り、開いた時点で待たせません。続きを読む経路は購入履歴の画面が持ちます。
 *
 * 部分的な失敗を許しません。どれも自分自身の情報で、片方だけが出ている画面は「何かが壊れている」
 * 以上のことを伝えないためです。失敗は route の `error` 境界が受けます。
 */
export const MypagePageContent = withScreenSpan(
  "features/account/mypage/page-content",
  async () => {
    const [profile, summary, purchases] = await Promise.all([
      getMyProfile(),
      getMyPurchaseSummary(),
      getMyPurchases({ first: HISTORY_PAGE_SIZE, includeOtherUsers: false }),
    ]);

    return <MypageView profile={profile} purchases={purchases} summary={summary} />;
  },
);
