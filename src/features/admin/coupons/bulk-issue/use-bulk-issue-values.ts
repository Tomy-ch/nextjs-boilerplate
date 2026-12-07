"use client";

import { type CouponFormRead, useCouponFormValues } from "../../use-coupon-form-values";
import {
  bulkIssueSubmissionOf,
  EMPTY_BULK_ISSUE_OWN_VALUES,
  toBulkIssueDraft,
} from "./issue-rules";

/** 画面の入力を送信用の瞬間に変えてから発行条件として読む。
 * @param own - 期限の入力
 * @param discount - 値引きの入力
 * @param scope - 対象範囲の入力
 * @returns 発行条件または欄ごとの誤り
 */
const readBulkIssue: CouponFormRead<"expiresAt"> = (own, discount, scope) =>
  toBulkIssueDraft(bulkIssueSubmissionOf(own, discount, scope));

/** 一括発行の入力、触れた欄と検証結果を保持する。
 * @returns 入力値と更新・検証・初期化の操作
 */
export function useBulkIssueValues() {
  return useCouponFormValues(EMPTY_BULK_ISSUE_OWN_VALUES, readBulkIssue);
}
