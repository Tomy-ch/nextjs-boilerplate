import "server-only";

import { getMediaConfig } from "@/config/media/media.server";
import { mediaUrl } from "@/model/media";

/**
 * 設定された配信元でオブジェクトキーを URL へ解決する。
 *
 * @param imagePath - 解決するオブジェクトキー
 * @returns 解決した URL。解決できなければ `null`
 */
export function resolveMediaUrl(imagePath: string | null): string | null {
  return mediaUrl(getMediaConfig().origin, imagePath);
}
