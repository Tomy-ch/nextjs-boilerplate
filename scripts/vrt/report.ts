// Playwright の JSON レポートから、基準画像と食い違った story を取り出す。
//
// 取り出した集合は 3 つの用途を持つ。PR コメントの一覧表、承認時に撮り直す範囲、そして手元で
// 見直す範囲で、どれも同じ集合であることに意味がある。表に出ていない story が承認で撮り直され
// ると、報告されていない差分が黙って基準画像へ入る。

import {
  asArray,
  isFailed,
  type JSONAnnotation,
  type JSONError,
  type JSONResult,
  type JSONTest,
  parseSpecs,
} from "../lib/playwright-report.js";

/** 基準画像と食い違った story 1 件。 */
export type Failure = {
  /** story の id。基準画像のファイル名であり、撮り直す範囲の指定でもある。 */
  id: string;
  /** sidebar の見出しと story 名。人がどの部品かを読むために持つ。 */
  title: string;
  /** 配色テーマ（Playwright の project 名）。 */
  theme: string;
  /** 食い違った画素数。取り出せなければ null。 */
  diffPixels: number | null;
};

const STORY_ANNOTATION = "story";
const DIFF_PIXELS_PATTERN = /^[ \t]*(\d+) pixels .* are different\.$/m;
/** 一覧表に並べる上限。これを超えた分は件数だけを添える。 */
export const TABLE_LIMIT = 20;

/**
 * JSON レポートから食い違った story を取り出す。
 *
 * @remarks
 * 期待した形でなければ例外を投げます。0 件へ縮退させると、レポートの形が変わったときに
 * 「差分なし」と読めてしまい、承認の範囲も空になります。
 *
 * @param json - Playwright の JSON レポート
 * @returns 食い違った story。id、次にテーマの順
 * @throws レポートが期待した形でないとき
 */
export function collectFailures(json: string): Failure[] {
  const failures: Failure[] = [];

  for (const spec of parseSpecs(json)) {
    for (const test of asArray<JSONTest>(spec.tests)) {
      if (!isFailed(test)) continue;
      const id = storyID(test.annotations);
      if (id === null) continue;
      failures.push({
        id,
        title: typeof spec.title === "string" ? spec.title : id,
        theme: typeof test.projectName === "string" ? test.projectName : "",
        diffPixels: diffPixels(test.results),
      });
    }
  }

  return failures.sort((a, b) => a.id.localeCompare(b.id) || a.theme.localeCompare(b.theme));
}

/**
 * PR コメントへ載せる一覧表を組む。
 *
 * @param failures - 食い違った story
 * @returns Markdown の表。上限を超えた分は件数だけを添える
 */
export function formatTable(failures: Failure[]): string {
  if (failures.length === 0) return "差分はありません。";

  const shown = failures.slice(0, TABLE_LIMIT);
  const rows = shown.map(
    (failure) =>
      `| ${cell(failure.title)} | ${cell(failure.theme)} | ${formatPixels(failure.diffPixels)} | \`${failure.id}\` |`,
  );
  const table = [
    `${failures.length} 件の story が基準画像と食い違いました。`,
    "",
    "| story | テーマ | 差分 | id |",
    "| --- | --- | --- | --- |",
    ...rows,
  ];
  if (failures.length > shown.length) {
    table.push(
      "",
      `ほか ${failures.length - shown.length} 件（全件は artifact のレポートで見る）。`,
    );
  }

  return table.join("\n");
}

/**
 * 撮り直す範囲として渡す story の id を並べる。テーマ違いは同じ id なので 1 件に畳む。
 *
 * @param failures - 食い違った story
 * @returns 重複を除いて並べた id のカンマ区切り
 */
export function formatStoryIDs(failures: Failure[]): string {
  return [...new Set(failures.map((failure) => failure.id))].sort().join(",");
}

/**
 * 注記から story の id を取る。注記が無いものは VRT の対象外なので飛ばす。
 *
 * @param annotations - テストの注記
 * @returns story の id。無ければ null
 */
function storyID(annotations: unknown): string | null {
  for (const annotation of asArray<JSONAnnotation>(annotations)) {
    if (annotation.type === STORY_ANNOTATION && typeof annotation.description === "string") {
      return annotation.description;
    }
  }

  return null;
}

/**
 * 食い違った画素数をエラー本文から取る。
 *
 * @remarks
 * 画素数はエラー本文にしか出ない。取れなくても報告は続ける（件数と id は分かる）。
 *
 * @param results - テストの試行結果
 * @returns 画素数。取れなければ null
 */
function diffPixels(results: unknown): number | null {
  for (const result of asArray<JSONResult>(results)) {
    for (const error of asArray<JSONError>(result.errors)) {
      if (typeof error.message !== "string") continue;
      const match = DIFF_PIXELS_PATTERN.exec(error.message);
      if (match) return Number(match[1]);
    }
  }

  return null;
}

/**
 * 表の升目へ入れられる形にする。
 *
 * @remarks
 * story の見出しはソースが決めるので、PR を出した側が中身を持ちます。この表は畳んだフェンスの
 * 外で描画されるため、升目の区切りと改行をそのまま通すと、行の形を壊して以降を任意の Markdown
 * として書けます。
 *
 * **逆斜線を先に退避します。** 後に回すと、退避のために足した逆斜線まで対象になり、区切りの
 * 退避が打ち消されます。
 *
 * @param text - 升目へ入れる文字列
 * @returns 逆斜線と区切りを退避し、改行を空白にした文字列
 */
function cell(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\|/g, String.raw`\|`)
    .replace(/[\r\n]+/g, " ");
}

/**
 * 画素数を表の升目の表記にする。
 *
 * @param pixels - 画素数。取れなかったときは null
 * @returns 桁区切り付きの画素数。null なら `—`
 */
function formatPixels(pixels: number | null): string {
  return pixels === null ? "—" : `${pixels.toLocaleString("en-US")} px`;
}
