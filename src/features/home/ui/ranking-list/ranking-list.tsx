import Link from "next/link";

import { Separator } from "@/components/design-system/display/separator/separator";
import { formatDecimalMoney } from "@/model/money";
import type { ProductRankingEntry } from "@/model/product/product";
import { withPartSpan } from "@/observability/render-span";

/** `RankingList` の props。 */
export type RankingListProps = {
  /** 販売数量の降順で並んだ商品。空なら節ごと描かない。 */
  entries: readonly ProductRankingEntry[];
};

/**
 * 売れ筋ランキング。
 *
 * @remarks
 * カードではなく行で並べます。順位の比較が主眼なので、縦に詰めて隣の行と見比べられる形に
 * しています。
 */
export const RankingList = withPartSpan(
  "features/home/ui/ranking-list/ranking-list",
  ({ entries }: RankingListProps) => {
    if (entries.length === 0) {
      return null;
    }

    return (
      <section>
        <h2 className="text-lg font-emphasis">売れ筋ランキング</h2>
        <ol className="mt-4">
          {entries.map((entry, index) => (
            <li key={entry.productId}>
              {index === 0 ? null : <Separator />}
              <div className="flex items-center gap-4 py-3">
                <span className="w-6 shrink-0 text-center text-lg font-emphasis tabular-nums">
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1 break-words">
                  <Link
                    className="rounded-xs font-emphasis hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-active focus-visible:shadow-glow-primary"
                    href={`/products/${entry.productId}`}
                  >
                    {entry.name}
                  </Link>
                </span>
                <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                  {entry.soldQuantity} 個
                </span>
                <span className="w-20 shrink-0 text-right font-emphasis tabular-nums">
                  {formatDecimalMoney(entry.price)}
                </span>
              </div>
            </li>
          ))}
        </ol>
      </section>
    );
  },
);
