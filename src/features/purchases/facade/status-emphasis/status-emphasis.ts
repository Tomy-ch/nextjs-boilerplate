import {
  BADGE_VARIANT,
  type BadgeVariant,
} from "@/components/design-system/display/badge/badge.definition";
import { PURCHASE_STATUS } from "@/model/purchase/purchase-status";

/** 望ましい終端に達した購入のステータス。 */
const SETTLED_STATUS_CODES: ReadonlySet<number> = new Set([
  PURCHASE_STATUS.COMPLETED,
  PURCHASE_STATUS.DELIVERED,
]);

/** 取り消された購入のステータス。 */
const CANCELED_STATUS_CODES: ReadonlySet<number> = new Set([PURCHASE_STATUS.CANCELED]);

/** 進行中のステータス。終端でも取り消しでもない、マスタに載っている業務キー。 */
const IN_PROGRESS_STATUS_CODES: ReadonlySet<number> = new Set([
  PURCHASE_STATUS.UNPROCESSED,
  PURCHASE_STATUS.ACCEPTED,
  PURCHASE_STATUS.CONFIRMING,
  PURCHASE_STATUS.PROCESSING,
  PURCHASE_STATUS.PAID,
  PURCHASE_STATUS.SHIPPED,
]);

/** 知らない業務キーの見た目。 */
const UNKNOWN_STATUS_EMPHASIS: BadgeVariant = BADGE_VARIANT.GHOST;

/**
 * ステータスの業務キーから、badge の見た目を選ぶ。
 *
 * @remarks
 * 3 つに束ねる根拠と、色を文言の補強に留める根拠は
 * [画面要件](../../../../../docs/spec/route/shop/purchases/page.screen.md#how-status-looks) の "How Status Looks"。
 *
 * @param statusCode - 購入ステータスの業務キー。
 * @returns 対応する badge の見た目。
 */
export function toStatusEmphasis(statusCode: number): BadgeVariant {
  if (SETTLED_STATUS_CODES.has(statusCode)) {
    return BADGE_VARIANT.SUCCESS;
  }

  if (CANCELED_STATUS_CODES.has(statusCode)) {
    return BADGE_VARIANT.DESTRUCTIVE;
  }

  if (IN_PROGRESS_STATUS_CODES.has(statusCode)) {
    return BADGE_VARIANT.SECONDARY;
  }

  return UNKNOWN_STATUS_EMPHASIS;
}
