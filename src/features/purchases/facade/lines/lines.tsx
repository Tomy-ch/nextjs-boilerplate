import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/design-system/display/card/card";
import { formatDecimalMoney } from "@/model/money";
import type { PurchaseLine } from "@/model/purchase/purchase";

/** `PurchaseLineList` の props。 */
export type PurchaseLineListProps = {
  /** 購入した明細。 */
  lines: readonly PurchaseLine[];
};

/**
 * 購入した明細。
 *
 * @remarks
 * 単価と商品名が別の時点を指す理由は {@link PurchaseLine} が持ちます。
 *
 * 行ごとの金額は出さない
 * （[画面要件](<../../../../../docs/spec/route/shop/purchases/[code]/page.screen.md#what-it-shows>)）。
 *
 * @see Storybook `Features/Purchases/LineList`
 */
export function PurchaseLineList({ lines }: PurchaseLineListProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>ご購入いただいた商品</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {lines.map((line) => (
            <li className="flex flex-wrap items-start gap-x-4 gap-y-1 py-4" key={line.productId}>
              <div className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
                <p className="font-emphasis text-sm">{line.productName}</p>
                <p className="text-muted-foreground text-sm">{`${formatDecimalMoney(line.unitPrice)} / 個`}</p>
              </div>
              <p className="text-sm tabular-nums">{`${line.quantity} 個`}</p>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
