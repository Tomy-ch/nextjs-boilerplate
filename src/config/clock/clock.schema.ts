import { z } from "zod";

const fixedNow = z
  .string()
  .trim()
  .optional()
  .refine((value) => value === undefined || value === "" || !Number.isNaN(Date.parse(value)), {
    error: "ISO 8601 の日時を指定してください",
  })
  .transform((value) => (value === undefined || value === "" ? undefined : value));

/**
 * 画面が読む「いま」を固定する指定を検証する。
 *
 * @remarks
 * **未設定と空文字はどちらも「固定しない」です。** どちらも実時計を使います。
 * 検証で時刻を固定する場合だけ、環境変数に日時を指定します。
 *
 * @returns 固定する「いま」の検証器
 */
export function fixedNowValidator() {
  return fixedNow;
}

export type ClockEnvironment = {
  CLOCK_FIXED_NOW: z.infer<ReturnType<typeof fixedNowValidator>>;
};
