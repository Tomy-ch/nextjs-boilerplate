// 置き場の基準画像と撮影対象を突き合わせる。
// 両方向を見る理由は baseline/README.md「The reconciliation check runs both ways」を参照。
import { readdirSync } from "node:fs";
import path from "node:path";

import { SCREEN_AREA } from "./store";

/** 基準画像の拡張子。 */
export const EXTENSION = ".png";

/**
 * 孤児になった基準画像を、レポートへ運ぶための注記の型。
 *
 * @remarks
 * 対応する撮影対象がなくなった画像の扱いは baseline/README.md「The reconciliation check runs both ways」を参照。
 */
export const BASELINE_ORPHAN = "baseline-orphan";

/**
 * 基準画像を持たない撮影対象を、レポートへ運ぶための注記の型。
 *
 * @remarks
 * 不足分を撮影対象に加える条件は baseline/README.md「The reconciliation check runs both ways」を参照。
 */
export const BASELINE_MISSING = "baseline-missing";

/**
 * 指定した置き場から基準画像の相対パスを列挙する。
 *
 * @remarks
 * 共有の置き場を根にした場合、画面単位の区画は除外します。
 * 区画の構成は baseline/README.md「Shape of the store」を参照。
 *
 * @param root - 列挙を始める置き場のディレクトリ。
 * @returns 基準画像の相対パス。パス区切りは `/` で、昇順。
 * @throws 置き場の一覧を読み取れない場合。
 */
export function listBaselines(root: string): string[] {
  return readdirSync(root, { recursive: true })
    .map((entry) => entry.toString().split(path.sep).join("/"))
    .filter((entry) => entry.endsWith(EXTENSION) && !entry.startsWith(`${SCREEN_AREA}/`))
    .sort();
}

/**
 * 撮影対象のどれにも対応しない基準画像を見つける。
 *
 * @param present - 置き場にある基準画像の相対パス。
 * @param expected - 撮影対象に必要な基準画像の相対パス。
 * @returns 撮影対象を持たない画像の相対パス。昇順。
 */
export function orphanBaselines(present: readonly string[], expected: readonly string[]): string[] {
  const wanted = new Set(expected);

  return present.filter((baseline) => !wanted.has(baseline)).sort();
}

/**
 * 撮影対象に対応する基準画像のうち、置き場に無いものを見つける。
 *
 * @param present - 置き場にある基準画像の相対パス。
 * @param expected - 撮影対象に必要な基準画像の相対パス。
 * @returns 置き場に無い画像の相対パス。昇順。
 */
export function missingBaselines(
  present: readonly string[],
  expected: readonly string[],
): string[] {
  const found = new Set(present);

  return expected.filter((baseline) => !found.has(baseline)).sort();
}

/**
 * 基準画像の相対パスから、撮影対象の名前を取る。
 *
 * @remarks
 * ファイル名と撮影対象の名前の対応は baseline/README.md「Shape of the store」を参照。
 *
 * @param baseline - 置き場からの相対パス
 * @returns ファイル名。末尾が `.png` の場合は拡張子を除く。
 */
export function baselineName(baseline: string): string {
  return path.basename(baseline, EXTENSION);
}
