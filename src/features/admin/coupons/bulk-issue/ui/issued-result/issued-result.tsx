"use client";

import Link from "next/link";
import { FormFeedback } from "@/components/app-starter/form-feedback/form-feedback";
import { Button } from "@/components/design-system/action/button/button";
import type { CouponBulkIssueResult } from "@/model/coupon/coupon-bulk-issue";
import { formatDateTime } from "@/model/datetime";
import { formatNumber } from "@/model/number";
import { ADMIN_CAMPAIGN_LIST_PATH } from "../../../../paths";
import type { BulkIssueConfirmation } from "../../issue-summary";

export type BulkIssuedResultProps = {
  /** backend が確定した日時と件数。 */
  readonly result: CouponBulkIssueResult;
  /** 発行した条件の復唱。 */
  readonly summary: BulkIssueConfirmation["summary"];
  /** 新しい発行を始める操作。 */
  readonly onIssueAnother: () => void;
};

/** 発行の確定結果を表示し、新しい発行への導線を置く。 */
export function BulkIssuedResult({ onIssueAnother, result, summary }: BulkIssuedResultProps) {
  return (
    <div className="grid gap-4">
      <FormFeedback title="一括発行が完了しました">
        <dl className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-[max-content_minmax(0,1fr)]">
          <dt className="text-muted-foreground">受給対象の利用者</dt>
          <dd className="tabular-nums">{formatNumber(result.recipientCount)} 人</dd>
          <dt className="text-muted-foreground">発行したクーポン</dt>
          <dd className="tabular-nums">{formatNumber(result.issuedCouponCount)} 枚</dd>
          <dt className="text-muted-foreground">発行日時</dt>
          <dd>{formatDateTime(new Date(result.issuedAt))}</dd>
          <dt className="text-muted-foreground">有効期限（日本時間）</dt>
          <dd>{formatDateTime(new Date(result.expiresAt))}</dd>
          {summary.map(({ detail, term }) => (
            <div className="contents" key={term}>
              <dt className="text-muted-foreground">{term}</dt>
              <dd className="break-words">{detail}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-xs">
          この結果は画面を読み込み直すと消えます。発行は取り消せません。
        </p>
      </FormFeedback>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={onIssueAnother} type="button" variant="outline">
          新しく一括発行する
        </Button>
        <Button asChild variant="ghost">
          <Link href={ADMIN_CAMPAIGN_LIST_PATH}>キャンペーン一覧へ戻る</Link>
        </Button>
      </div>
    </div>
  );
}
