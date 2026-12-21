import type { CouponDiscount, CouponScopeTarget } from "../coupon/coupon";

/**
 * 新しく定義するキャンペーンの内容。
 *
 * @remarks
 * 配るクーポンの中身と、キャンペーン自身の条件（配布期間・上限）を 1 つに持ちます。定義は後から
 * 変えられません（`docs/spec/route/admin/campaigns/new/page.function.md#actor-and-ownership`）。
 * `code` は送る前に正規化を済ませた値です（同 `#what-is-sent`）。
 */
export type CampaignDraft = {
  readonly code: string;
  readonly discount: CouponDiscount;
  readonly scope: CouponScopeTarget;
  /** 配るクーポンを使うのに要る購入額の下限。最小単位の整数。条件が無ければ `null`。 */
  readonly minPurchaseAmount: number | null;
  /** 配るクーポンが使えるようになる日時。受け取った時点から使えるなら `null`。 */
  readonly usableFrom: Date | null;
  /** 配るクーポンの有効期限。 */
  readonly couponExpiresAt: Date;
  /** 配布期間の開始。この時刻ちょうどを含む。 */
  readonly startsAt: Date;
  /** 配布期間の終了。この時刻ちょうどを含まない。 */
  readonly endsAt: Date;
  /** 配れるクーポンの総枚数。 */
  readonly totalLimit: number;
  /** 1 人が受け取れる枚数。 */
  readonly perUserLimit: number;
};
