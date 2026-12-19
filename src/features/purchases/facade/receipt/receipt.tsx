import type { ReactNode } from "react";

import { Badge } from "@/components/design-system/display/badge/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/design-system/display/card/card";
import {
  KeyValueItem,
  KeyValueLabel,
  KeyValueList,
  KeyValueValue,
} from "@/components/design-system/display/key-value-list/key-value-list";
import { formatDateTime } from "@/model/datetime";
import type { Purchase } from "@/model/purchase/purchase";

import { toStatusEmphasis } from "../status-emphasis/status-emphasis";

/** `PurchaseReceiptCard` の props。 */
export type PurchaseReceiptCardProps = {
  /** 表示する購入。 */
  purchase: Purchase;
  /**
   * この購入に対してできること。
   *
   * @remarks
   * 何を置けるかは画面によって違うので、器の側は受け取った物を控えの末尾へ置くだけです。
   * **余白も紙面での扱いも渡す側が持ちます。** 器が包むと、置くものが何も無いときに空の器だけが
   * 余白を占めます。購入完了の画面は渡しません。買った直後に控えを見せる場なので、そこから状態を
   * 動かす操作は置きません。
   */
  actions?: ReactNode;
};

/**
 * 注文番号（購入コード）・注文日時・状況を見せる控え。
 *
 * @remarks
 * 注文番号は折り返す。状況は一覧の行と同じ色の badge で示す
 * （[画面要件](<../../../../../docs/spec/route/shop/purchases/[code]/page.screen.md#what-it-shows>)）。
 *
 * @see Storybook `Features/Purchases/ReceiptCard`
 */
export function PurchaseReceiptCard({ purchase, actions }: PurchaseReceiptCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>ご注文の控え</CardTitle>
      </CardHeader>
      <CardContent>
        <KeyValueList>
          <KeyValueItem>
            <KeyValueLabel>注文番号</KeyValueLabel>
            <KeyValueValue className="break-all font-mono">{purchase.code}</KeyValueValue>
          </KeyValueItem>
          <KeyValueItem>
            <KeyValueLabel>注文日時</KeyValueLabel>
            <KeyValueValue>{formatDateTime(purchase.orderedAt)}</KeyValueValue>
          </KeyValueItem>
          <KeyValueItem>
            <KeyValueLabel>状況</KeyValueLabel>
            <KeyValueValue>
              <Badge variant={toStatusEmphasis(purchase.statusCode)}>{purchase.statusName}</Badge>
            </KeyValueValue>
          </KeyValueItem>
        </KeyValueList>
        {actions}
      </CardContent>
    </Card>
  );
}
