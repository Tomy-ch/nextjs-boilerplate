// YAML 定義に現れる `uses:` の値の収集。
//
// `jobs.<id>.steps[].uses` / `runs.steps[].uses` の形を決め打ちで辿らず、解決済みの
// JS 値を再帰的に走査する。alias とマージキー経由で書かれた `uses:` も、パーサの解決を
// 通した後なら同じように現れるため、記法ごとの取りこぼしが出ない。
import type { Document } from "yaml";

import { errorMessage } from "../lib/error-message.js";
import { parseWorkflowDocument } from "../lib/workflow-files.js";

/**
 * YAML 文書をパーサが解決した JS 値にする。alias とマージキー（`<<`）はここで展開される。
 *
 * @param file - 失敗の文言に添えるファイル名
 * @param doc - パース済みの文書
 * @returns 解決済みの値
 * @throws alias やマージキーを解決できないとき
 */
export function toJS(file: string, doc: Document): unknown {
  try {
    return doc.toJS({ merge: true });
  } catch (e) {
    throw new Error(`${file}: YAML を解決できません: ${errorMessage(e)}`);
  }
}

/**
 * YAML 定義に現れる `uses:` の値を集める。
 *
 * @param file - 定義ファイルのパス
 * @param source - 定義ファイルの内容
 * @returns `uses:` の値
 */
export function collectUses(file: string, source: string): string[] {
  const found: string[] = [];
  collectUsesFromValue(toJS(file, parseWorkflowDocument(file, source)), found);
  return found;
}

/**
 * 解決済みの値を再帰的に辿り、`uses:` の値を集める。
 *
 * @param value - 解決済みの値
 * @param out - 見つけた値を積む先
 */
export function collectUsesFromValue(value: unknown, out: string[]): void {
  if (Array.isArray(value)) {
    for (const item of value) collectUsesFromValue(item, out);
    return;
  }
  if (value === null || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    if (key === "uses" && typeof child === "string") out.push(child);
    collectUsesFromValue(child, out);
  }
}
