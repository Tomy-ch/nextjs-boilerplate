/**
 * ページに分かれて届く所見の検索結果を、1 つの応答へまとめる。
 *
 * @remarks
 * 所見の件数はそのまま SARIF の結果と PR へ報告する件数になる。取り切れなかった分を黙って
 * 落とすと、報告は全件に見えたまま欠ける。**取れた件数が `paging.total` に届かなければ例外で
 * 止める。**
 */

import { ISSUE_PAGE_SIZE, MAX_SERVABLE_ISSUES } from "./endpoints.js";
import { fieldOf, itemsOf } from "./payload.js";

/**
 * 応答が名乗る所見の総数を読む。
 *
 * @param page - `/api/issues/search` の応答 1 ページ。
 * @returns `paging.total` の値。
 * @throws `paging.total` が数として読めないとき。読めないまま進めると、何件落としたかが分からない。
 */
function totalOf(page: unknown): number {
  const total = fieldOf(fieldOf(page, "paging"), "total");

  if (typeof total !== "number") {
    throw new TypeError(
      "所見の検索結果が paging.total を持たず、全件を取れたかを確かめられません。",
    );
  }

  return total;
}

/**
 * 全件を取るのに要るページ数を、先頭のページから決める。
 *
 * @param firstPage - `/api/issues/search` の応答の 1 ページ目。
 * @returns 取るページ数。所見が 0 件でも 1 ページ目は取ってあるので 1 以上。
 * @throws `paging.total` が読めないとき、または SonarCloud がページを送っても返せない件数のとき。
 */
export function issuePageCount(firstPage: unknown): number {
  const total = totalOf(firstPage);

  if (total > MAX_SERVABLE_ISSUES) {
    throw new Error(
      `未解決の所見が ${total} 件あり、SonarCloud が返せる ${MAX_SERVABLE_ISSUES} 件を超えています。` +
        "全件を報告できないため止めます。",
    );
  }

  return Math.max(1, Math.ceil(total / ISSUE_PAGE_SIZE));
}

/**
 * 同じ `key` を持つ要素を、最初に現れたものだけ残す。
 *
 * @remarks
 * ページを取るあいだに所見が増減すると、境目の要素が隣のページにも現れる。
 *
 * @param items - 並べた要素。
 * @returns 重複を除いた要素。`key` を持たない要素はすべて残す。
 */
function uniqueByKey(items: readonly unknown[]): unknown[] {
  const seen = new Set<unknown>();

  return items.filter((item) => {
    const key = fieldOf(item, "key");

    if (key === undefined) {
      return true;
    }

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);

    return true;
  });
}

/** 全ページを結合した所見の検索結果。`/api/issues/search` の応答と同じ綴りで読める。 */
export type MergedIssues = {
  readonly issues: readonly unknown[];
  readonly components: readonly unknown[];
  readonly paging: { readonly pageIndex: 1; readonly pageSize: number; readonly total: number };
};

/**
 * ページごとの応答を、全件を持つ 1 つの応答へまとめる。
 *
 * @param pages - `/api/issues/search` の応答を、1 ページ目から順に並べたもの。
 * @returns 全ページの `issues` と `components` を重複なく結合したもの。
 * @throws 1 ページ目の `paging.total` が読めないとき、または結合した所見がその件数に届かないとき。
 */
export function mergeIssuePages(pages: readonly unknown[]): MergedIssues {
  const total = totalOf(pages[0]);
  const issues = uniqueByKey(pages.flatMap((page) => itemsOf(fieldOf(page, "issues"))));

  if (issues.length < total) {
    throw new Error(
      `未解決の所見 ${total} 件のうち ${issues.length} 件しか取得できませんでした。` +
        "全件を報告できないため止めます。",
    );
  }

  return {
    issues,
    components: uniqueByKey(pages.flatMap((page) => itemsOf(fieldOf(page, "components")))),
    paging: { pageIndex: 1, pageSize: issues.length, total },
  };
}
