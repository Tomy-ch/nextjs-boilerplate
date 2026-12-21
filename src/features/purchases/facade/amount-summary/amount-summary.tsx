import type { ReactNode } from "react";

import { AmountWithReference } from "@/components/design-system/display/amount-with-reference/amount-with-reference";
import { Separator } from "@/components/design-system/display/separator/separator";
import { formatMoney, type ReferenceAmount } from "@/model/money";
import type { Purchase } from "@/model/purchase/purchase";

/** `PurchaseAmountSummary` の props。 */
export type PurchaseAmountSummaryProps = {
  /** 表示する購入。 */
  purchase: Purchase;
  /** 合計の参考換算額。読めなければ null。 */
  reference: ReferenceAmount | null;
  /** 値引きの行の直下に添える、値引きの中身。値引きの行が無ければ描かない。 */
  discountDetail?: ReactNode;
};

/**
 * 請求額の内訳。
 *
 * @remarks
 * 金額はバックエンドが決めた確定値で足し直さない。参考換算額は合計にだけ添える
 * （[機能要件](<../../../../../docs/spec/route/shop/purchases/[code]/page.function.md#amounts>) /
 * [画面要件](<../../../../../docs/spec/route/shop/purchases/[code]/page.screen.md#how-amounts-look>)）。
 *
 * 値引きの行は値引きが立っているときだけ負の符号で出し、中身は `discountDetail` で受ける。
 * 切り替えの振る舞いは
 * [`AmountWithReference`](../../../../components/design-system/display/amount-with-reference/README.md)
 * が持つ。
 *
 * @see Storybook `Features/Purchases/AmountSummary`
 */
export function PurchaseAmountSummary({
  purchase,
  reference,
  discountDetail,
}: PurchaseAmountSummaryProps) {
  const rows: { label: string; amount: number; detail?: ReactNode }[] = [
    { label: "小計", amount: purchase.subtotalAmount },
    ...(purchase.discountAmount > 0
      ? [{ label: "クーポン値引き", amount: -purchase.discountAmount, detail: discountDetail }]
      : []),
    { label: "税", amount: purchase.taxAmount },
    { label: "送料", amount: purchase.shippingFee },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        {rows.map((row) => (
          <div key={row.label}>
            <p className="flex items-baseline justify-between gap-2 text-sm">
              <span className="text-muted-foreground">{row.label}</span>
              <span className="tabular-nums">{formatMoney(row.amount)}</span>
            </p>
            {row.detail}
          </div>
        ))}
      </div>
      <Separator />
      <AmountWithReference amount={purchase.totalAmount} label="合計" reference={reference} />
    </div>
  );
}
