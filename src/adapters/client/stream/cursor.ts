import * as z from "zod/mini";

/**
 * stream 内の位置。
 *
 * @remarks
 * **10 進の文字列として持ちます。** 許可する 19 桁は JavaScript の整数が正確に表せる範囲を
 * 超えるため、数値へ直すと大きい位置で隣の値と区別が付かなくなります。比較は
 * {@link isAfterCursor} が `BigInt` で行います。
 */
export const streamCursorSchema = z.string().check(z.regex(/^(0|[1-9]\d{0,18})$/));

/** 購読の開始位置と、届いた event の位置。 */
export type StreamCursor = z.infer<typeof streamCursorSchema>;

/** stream の先頭。まだ 1 件も受け取っていない購読はここから始まる。 */
export const STREAM_ORIGIN: StreamCursor = "0";

/**
 * 数値で受け取った購読の位置を、stream の文字列表現へ変換する。
 *
 * @remarks
 * 呼び出し元は、JavaScript の数値で正確に表せる整数を渡します。
 *
 * @param value - 購読の位置（整数）
 * @returns stream の側で扱う文字列表現の位置
 * @throws 負の値・小数・19 桁を超える値など、スキーマが許す位置の形に合わないとき
 */
export function toStreamCursor(value: number): StreamCursor {
  return streamCursorSchema.parse(String(value));
}

/**
 * `candidate` が `baseline` より後ろの位置かどうか。
 *
 * @param candidate - 比較する位置
 * @param baseline - 基準になる位置
 * @returns `candidate` が `baseline` より後ろなら `true`
 */
export function isAfterCursor(candidate: StreamCursor, baseline: StreamCursor): boolean {
  return BigInt(candidate) > BigInt(baseline);
}
