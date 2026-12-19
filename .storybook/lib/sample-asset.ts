// カタログが配信するサンプル資材の URL。実体は `../public/`（[README](../public/README.md)）。
/** 利用者の顔として出す絵。 */
export const SAMPLE_AVATAR_URL = "/sample-avatar.svg";

/** 添付されたファイルの縮小版として出す絵。 */
export const SAMPLE_DOCUMENT_URL = "/sample-document.svg";

/** 絵そのものが主題ではない場所へ置く絵。 */
export const SAMPLE_ITEM_URLS = [
  "/sample-item-1.svg",
  "/sample-item-2.svg",
  "/sample-item-3.svg",
] as const;
