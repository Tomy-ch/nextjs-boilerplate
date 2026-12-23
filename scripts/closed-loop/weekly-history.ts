import { z } from "zod";

const MAX_PAGES = 50;

const QUERY = `
  query($owner: String!, $repo: String!, $cursor: String) {
    repository(owner: $owner, name: $repo) {
      issues(first: 50, after: $cursor, filterBy: { labels: ["feedback"] },
             orderBy: { field: CREATED_AT, direction: DESC }) {
        nodes {
          number
          body
          createdAt
          closedAt
          stateReason
          labels(first: 100) {
            nodes { name }
            pageInfo { hasNextPage }
          }
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
`;

const issue = z.object({
  number: z.number().int().positive(),
  body: z.string(),
  createdAt: z.iso.datetime(),
  closedAt: z.iso.datetime().nullable(),
  stateReason: z.string().nullable(),
  labels: z.object({
    nodes: z.array(z.object({ name: z.string() })),
    pageInfo: z.object({ hasNextPage: z.literal(false) }),
  }),
});

const response = z.object({
  errors: z.array(z.unknown()).length(0).optional(),
  data: z.object({
    repository: z.object({
      issues: z.object({
        nodes: z.array(issue),
        pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().min(1).nullable() }),
      }),
    }),
  }),
});

type Issue = z.infer<typeof issue>;

type History =
  | { readonly complete: true; readonly issues: readonly Issue[] }
  | {
      readonly complete: false;
      readonly diagnostic: string;
    };

/**
 * 週次集計に使うフィードバック Issue を取得する。
 *
 * @param slug - GitHub のリポジトリ名。形式は `owner/repo`。
 * @param gh - 読み取りクエリを実行し、その JSON を返す。
 * @param maxPages - 1回の集計で取得できる最大ページ数。
 * @returns 最後のページまで取得した履歴、または取得できた範囲の診断。
 * @remarks
 * 再計測は期間より前に着地した改善と、窓の終了より遅れて投稿された所見を使います。
 * 投稿時刻で API の取得範囲を絞ると、この両方を集計から落とします。
 */
export function fetchWeeklyHistory(
  slug: string,
  gh: (args: readonly string[]) => string,
  maxPages = MAX_PAGES,
): History {
  const [owner, repo] = slug.split("/");
  const issues = new Map<number, Issue>();
  const cursors = new Set<string>();
  let cursor: string | null = null;

  for (let page = 1; page <= maxPages; page += 1) {
    try {
      const raw: unknown = JSON.parse(
        gh([
          "api",
          "graphql",
          "-f",
          `query=${QUERY}`,
          "-f",
          `owner=${owner}`,
          "-f",
          `repo=${repo}`,
          ...(cursor === null ? [] : ["-f", `cursor=${cursor}`]),
        ]),
      );
      const { nodes, pageInfo } = response.parse(raw).data.repository.issues;

      for (const item of nodes) issues.set(item.number, item);
      if (!pageInfo.hasNextPage) return { complete: true, issues: [...issues.values()] };

      cursor = pageInfo.endCursor;
      if (cursor === null || cursors.has(cursor)) {
        return incomplete(issues, `${page} ページ目の次ページを特定できません`);
      }
      cursors.add(cursor);
    } catch {
      return incomplete(issues, `${page} ページ目を取得または検証できません`);
    }
  }

  return incomplete(issues, `取得上限の ${maxPages} ページに達しました`);
}

/**
 * 集計に使えない途中経過を表示用にまとめる。
 *
 * @param issues - 検証済みのページで得られた Issue。
 * @param reason - 入力やレスポンス本文を含まない取得停止理由。
 * @returns 途中までに取得した件数と投稿時刻の範囲。
 */
function incomplete(issues: ReadonlyMap<number, Issue>, reason: string): History {
  const dates = Array.from(issues.values(), (item) => item.createdAt).sort();
  const range = dates.length === 0 ? "取得範囲なし" : `投稿時刻 ${dates[0]} 〜 ${dates.at(-1)}`;

  return {
    complete: false,
    diagnostic: `履歴取得が不完全です。${reason}。取得済み ${issues.size} 件（${range}）。`,
  };
}
