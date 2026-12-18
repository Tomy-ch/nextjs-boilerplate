import type { MetadataRoute } from "next";

import { getSiteConfig } from "@/config/site/site.server";
import { PROTECTED_PREFIXES } from "@/model/authz";

/** 検索エンジンへ知らせるサイトマップの経路。`sitemap.ts` が配る。 */
const SITEMAP_PATH = "/sitemap.xml";

/**
 * クローラ制御。
 *
 * @remarks
 * **索引させない環境では全経路を断ります**（`docs/rules.md#config`）。
 *
 * 巡回を断る経路は、保護している経路の宣言（`model/authz`）から採ります。`noindex` と二重にしている
 * 理由と接頭辞照合は [README](./README.md#metadata-base-and-per-route-differences) が持ちます。
 */
export default function robots(): MetadataRoute.Robots {
  const site = getSiteConfig();

  if (!site.isIndexable) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }

  return {
    rules: { userAgent: "*", allow: "/", disallow: [...PROTECTED_PREFIXES] },
    sitemap: `${site.publicOrigin}${SITEMAP_PATH}`,
  };
}
