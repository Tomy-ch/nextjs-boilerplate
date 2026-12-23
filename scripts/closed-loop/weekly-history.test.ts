import { describe, expect, it, vi } from "vitest";

import { fetchWeeklyHistory } from "./weekly-history";

const CREATED = "2026-09-12T00:00:00Z";

function page(numbers: readonly number[], cursor: string | null, createdAt = CREATED): string {
  return JSON.stringify({
    data: {
      repository: {
        issues: {
          nodes: numbers.map((number) => ({
            number,
            body: "",
            createdAt,
            closedAt: null,
            stateReason: null,
            labels: { nodes: [], pageInfo: { hasNextPage: false } },
          })),
          pageInfo: { hasNextPage: cursor !== null, endCursor: cursor },
        },
      },
    },
  });
}

describe("fetchWeeklyHistory", () => {
  it("200件を超えた先のページから過去の所見も取得する", () => {
    const gh = vi
      .fn<(args: readonly string[]) => string>()
      .mockReturnValueOnce(
        page(
          Array.from({ length: 50 }, (_, i) => 201 + i),
          "page-2",
        ),
      )
      .mockReturnValueOnce(
        page(
          Array.from({ length: 50 }, (_, i) => 151 + i),
          "page-3",
        ),
      )
      .mockReturnValueOnce(
        page(
          Array.from({ length: 50 }, (_, i) => 101 + i),
          "page-4",
        ),
      )
      .mockReturnValueOnce(
        page(
          Array.from({ length: 50 }, (_, i) => 51 + i),
          "page-5",
        ),
      )
      .mockReturnValueOnce(page([50], null, "2026-01-02T00:00:00Z"));
    const result = fetchWeeklyHistory("owner/repo", gh);

    expect(result.complete).toBe(true);
    if (!result.complete) throw new Error(result.diagnostic);
    expect(result.issues).toHaveLength(201);
    expect(result.issues[200]).toMatchObject({ number: 50, createdAt: "2026-01-02T00:00:00Z" });
    expect(gh.mock.calls.slice(1).map(([args]) => args.at(-1))).toEqual([
      "cursor=page-2",
      "cursor=page-3",
      "cursor=page-4",
      "cursor=page-5",
    ]);
  });

  it("途中失敗では取得済みの範囲だけを知らせる", () => {
    const gh = vi
      .fn<(args: readonly string[]) => string>()
      .mockReturnValueOnce(page([12], "page-2"))
      .mockReturnValueOnce(page([11], "page-3", "2026-09-01T00:00:00Z"))
      .mockImplementationOnce(() => {
        throw new Error("private response");
      });
    expect(fetchWeeklyHistory("owner/repo", gh)).toEqual({
      complete: false,
      diagnostic: `履歴取得が不完全です。3 ページ目を取得または検証できません。取得済み 2 件（投稿時刻 2026-09-01T00:00:00Z 〜 ${CREATED}）。`,
    });
  });

  it("GraphQL エラーと投稿0件を区別する", () => {
    expect(fetchWeeklyHistory("owner/repo", () => JSON.stringify({ errors: [{}] }))).toEqual({
      complete: false,
      diagnostic:
        "履歴取得が不完全です。1 ページ目を取得または検証できません。取得済み 0 件（取得範囲なし）。",
    });
    expect(fetchWeeklyHistory("owner/repo", () => page([], null))).toEqual({
      complete: true,
      issues: [],
    });
  });

  it("同じカーソルが戻った場合は完了扱いにしない", () => {
    const gh = vi.fn().mockReturnValue(page([12], "repeated"));
    expect(fetchWeeklyHistory("owner/repo", gh)).toMatchObject({
      complete: false,
      diagnostic: expect.stringContaining("2 ページ目の次ページを特定できません"),
    });
    expect(gh).toHaveBeenCalledTimes(2);
  });

  it("次ページがあるのにカーソルが無ければ不完全と判定する", () => {
    const raw = page([12], null).replace(
      '"hasNextPage":false,"endCursor":null',
      '"hasNextPage":true,"endCursor":null',
    );
    expect(fetchWeeklyHistory("owner/repo", () => raw)).toMatchObject({
      complete: false,
      diagnostic: expect.stringContaining("1 ページ目の次ページを特定できません"),
    });
  });

  it("取得上限で打ち切った履歴を成功扱いにしない", () => {
    expect(fetchWeeklyHistory("owner/repo", () => page([12], "page-2"), 1)).toMatchObject({
      complete: false,
      diagnostic: expect.stringContaining("取得上限の 1 ページに達しました"),
    });
  });
});
