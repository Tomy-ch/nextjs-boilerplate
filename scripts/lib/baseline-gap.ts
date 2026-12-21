// 1 対 1 の検査が見つけた基準画像の不整合を、Playwright のレポートから読み戻す。
// 撮り直しとの関係は `baseline/README.md` を参照。
import { BASELINE_MISSING, BASELINE_ORPHAN, baselineName } from "../../baseline/lib/orphans.js";
import { taggedAnnotations } from "./playwright-report.js";

/**
 * 撮影対象を失った基準画像の一覧。
 *
 * @param json - Playwright の JSON レポート
 * @param tag - 1 対 1 の検査に付いている tag
 * @returns 置き場からの相対パス
 */
export function orphanedBaselines(json: string, tag: string): string[] {
  return taggedAnnotations(json, tag, BASELINE_ORPHAN);
}

/**
 * 基準画像を持たない撮影対象の名前。
 *
 * @param json - Playwright の JSON レポート
 * @param tag - 1 対 1 の検査に付いている tag
 * @returns 撮り直す範囲として渡せる名前
 */
export function baselinelessTargets(json: string, tag: string): string[] {
  return taggedAnnotations(json, tag, BASELINE_MISSING).map(baselineName);
}
