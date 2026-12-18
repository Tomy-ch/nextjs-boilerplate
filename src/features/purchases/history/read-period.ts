import { z } from "zod";

import { type RawSearchParams, singleValue } from "@/model/search-params";
import { CALENDAR_MONTH_PATTERN } from "@/model/time-window";

import { ALL_PERIOD, MAX_RECENT_DAYS, PERIOD_KEY, type PeriodSelection } from "./period";

// URL を読む側。組む側（period.ts）へ寄せない。組む側は client の部品が import する。

/** 暦月 1 つを表す `YYYY-MM`。書式は区間を組む側（`model`）が宣言したものを使う。 */
const monthSchema = singleValue(z.string().regex(CALENDAR_MONTH_PATTERN));

/**
 * 暦の上に実在する日付。
 *
 * @remarks
 * 書式の照合だけでは通ってしまう日（`2026-06-31` など）を弾きます。実在しない日は繰り上がって
 * 別の日になるため、`z.iso.date()` はそれも不正として扱います。
 */
const dateSchema = singleValue(z.iso.date());

/** 今日から遡る日数。上限は選択肢が決めるので、それを持つ側から引く。 */
const daysSchema = singleValue(z.coerce.number().int().min(1).max(MAX_RECENT_DAYS));

/**
 * 効いている期間の条件を読むスキーマ。
 *
 * @remarks
 * 読めない条件は全期間へ倒す
 * （[機能要件](../../../../docs/spec/route/shop/purchases/page.function.md#filtering-by-period)）。
 *
 * 日付の前後関係もここで見ます。終了日が開始日より前の要求は契約が 400 で返すため、渡す前に
 * 落とします。
 */
const periodSchema = z
  .union([
    z
      .object({
        [PERIOD_KEY.PERIOD]: singleValue(z.literal("month")),
        [PERIOD_KEY.MONTH]: monthSchema,
      })
      .transform((value): PeriodSelection => ({ kind: "month", month: value[PERIOD_KEY.MONTH] })),
    z
      .object({
        [PERIOD_KEY.PERIOD]: singleValue(z.literal("range")),
        [PERIOD_KEY.FROM]: dateSchema,
        [PERIOD_KEY.TO]: dateSchema,
      })
      .refine((value) => value[PERIOD_KEY.FROM] <= value[PERIOD_KEY.TO])
      .transform(
        (value): PeriodSelection => ({
          kind: "range",
          from: value[PERIOD_KEY.FROM],
          to: value[PERIOD_KEY.TO],
        }),
      ),
    z
      .object({
        [PERIOD_KEY.PERIOD]: singleValue(z.literal("recent")),
        [PERIOD_KEY.DAYS]: daysSchema,
      })
      .transform((value): PeriodSelection => ({ kind: "recent", days: value[PERIOD_KEY.DAYS] })),
  ])
  .catch(ALL_PERIOD);

/**
 * 素の `searchParams` から、効いている期間の条件を読む。
 *
 * @remarks
 * 判定は {@link periodSchema} が持つ。
 *
 * @param params - page が受け取った素の検索条件
 * @returns 読み取れなければ全期間へ倒した、いま効いている期間
 */
export function toPeriodSelection(params: RawSearchParams): PeriodSelection {
  return periodSchema.parse(params);
}
