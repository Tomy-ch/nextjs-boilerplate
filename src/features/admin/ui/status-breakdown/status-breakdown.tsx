import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/design-system/display/table/table";
import type { PurchaseStatusCount } from "@/model/dashboard/dashboard";
import { formatNumber } from "@/model/number";
import { withPartSpan } from "@/observability/render-span";
import { StatusBars } from "../status-bars/status-bars";

/** `StatusBreakdown` の props。 */
export type StatusBreakdownProps = {
  /** 契約が返した順序のままのステータス別件数。 */
  counts: readonly PurchaseStatusCount[];
};

const TITLE = "ステータス別の件数";

/**
 * 期間内に注文された購入を、ステータスごとに見せる。
 *
 * @remarks
 * 棒と表の併置、合計を出さないこと、並べ替えないことの理由は画面要件
 * （`docs/spec/route/admin/page.screen.md`）が持ちます。
 *
 * **棒も表もサーバで描き切ります。** 棒は渡された件数を並べるだけで操作を受けないため、
 * client 島にする理由がありません。
 *
 * @param props - 並べるステータス別件数
 *
 * @see Storybook `Features/Admin/StatusBreakdown`
 */
export const StatusBreakdown = withPartSpan(
  "features/admin/ui/status-breakdown/status-breakdown",
  ({ counts }: StatusBreakdownProps) => {
    return (
      <section>
        <h2 className="text-lg font-emphasis">{TITLE}</h2>
        {counts.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            この期間に注文された購入はありません。
          </p>
        ) : (
          <div className="mt-4 grid gap-6 lg:grid-cols-2 lg:items-start">
            <StatusBars counts={counts} />
            <Table label={TITLE}>
              <TableHeader>
                <TableRow>
                  <TableHead>ステータス</TableHead>
                  <TableHead className="text-right">件数</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {counts.map((entry) => (
                  <TableRow key={entry.statusId}>
                    <TableCell>{entry.statusName}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatNumber(entry.count)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    );
  },
);
