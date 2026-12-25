import { describe, expect, it } from "vitest";

import {
  describeVerdict,
  type HeadMove,
  headsAt,
  judgeApproval,
  knownPointers,
  type PullRequestHead,
  type SeenChange,
  type Verdict,
} from "./approval";

const NONE = "0000000000000000000000000000000000000000";

/** 同じ日の `minute` 分ちょうど。 */
const at = (minute: number, second = 0): string =>
  `2026-12-26T00:${String(minute).padStart(2, "0")}:${String(second).padStart(2, "0")}Z`;

const move = (minute: number, before: string, after: string): HeadMove => ({
  at: at(minute),
  before,
  after,
});

const OPEN: PullRequestHead = { sha: "head-b", closedAt: null };

/** 10 分に作り、20 分に head-b へ進めたブランチ。GitHub と同じく新しい順に並ぶ。 */
const MOVES: readonly HeadMove[] = [move(20, "head-a", "head-b"), move(10, NONE, "head-a")];

const change = (
  id: number,
  action: SeenChange["action"],
  pointers: readonly string[],
  pullRequest = 1,
): SeenChange => ({ id, pullRequest, action, at: at(id), pointers });

describe("headsAt", () => {
  // ----- 正常系 -----
  it("付け外しより前の最後の push が指した先頭を返す", () => {
    expect(headsAt(at(15), OPEN, MOVES)).toEqual(["head-a"]);
    expect(headsAt(at(25), OPEN, MOVES)).toEqual(["head-b"]);
  });

  it("push と同じ秒なら前後の先頭を両方返す", () => {
    expect(headsAt(at(20), OPEN, MOVES)).toEqual(["head-a", "head-b"]);
  });

  it("同じ秒に続いた push は、履歴の並びから前後を読む", () => {
    const burst = [
      move(20, "head-b", "head-c"),
      move(20, "head-a", "head-b"),
      move(10, NONE, "head-a"),
    ];
    const head: PullRequestHead = { sha: "head-c", closedAt: null };

    expect(headsAt(at(15), head, burst)).toEqual(["head-a"]);
    expect(headsAt(at(25), head, burst)).toEqual(["head-c"]);
    expect(headsAt(at(20), head, burst)).toEqual(["head-a", "head-b", "head-c"]);
  });

  it("同じ分でも秒が違えば push の前後を分ける", () => {
    expect(headsAt(at(19, 59), OPEN, MOVES)).toEqual(["head-a"]);
    expect(headsAt(at(20, 1), OPEN, MOVES)).toEqual(["head-b"]);
  });

  it("秒未満の差は同じ秒として読む", () => {
    expect(headsAt("2026-12-26T00:20:00.900Z", OPEN, MOVES)).toEqual(["head-a", "head-b"]);
  });

  it("0 で始まるだけの sha は先頭の候補に残す", () => {
    const moves = [move(20, "0a1b", "head-b"), move(10, NONE, "0a1b")];

    expect(headsAt(at(15), OPEN, moves)).toEqual(["0a1b"]);
  });

  it("PR が閉じたのと同じ秒の push は数えない", () => {
    const closed: PullRequestHead = { sha: "head-b", closedAt: at(30) };

    expect(headsAt(at(30), closed, [move(30, "head-b", "head-c"), ...MOVES])).toEqual(["head-b"]);
  });

  it("ブランチの作成と同じ秒なら作成後の先頭だけを返す", () => {
    expect(headsAt(at(10), OPEN, MOVES)).toEqual(["head-a"]);
  });

  it("PR が閉じた後は、消えて作り直されたブランチではなく PR の先頭を返す", () => {
    const closed: PullRequestHead = { sha: "head-b", closedAt: at(30) };
    const reused = [move(40, NONE, "head-z"), move(31, "head-b", NONE), ...MOVES];

    expect(headsAt(at(30), closed, reused)).toEqual(["head-b"]);
    expect(headsAt(at(45), closed, reused)).toEqual(["head-b"]);
  });

  it("PR が閉じる前は、後でブランチが消えていても当時の先頭を返す", () => {
    const closed: PullRequestHead = { sha: "head-b", closedAt: at(30) };

    expect(headsAt(at(15), closed, [move(31, "head-b", NONE), ...MOVES])).toEqual(["head-a"]);
  });

  // ----- 異常系 -----
  it("最新の push が履歴に載っていなければ空を返す", () => {
    const head: PullRequestHead = { sha: "head-c", closedAt: null };

    expect(headsAt(at(25), head, MOVES)).toEqual([]);
    expect(headsAt(at(20), head, MOVES)).toEqual([]);
  });

  it("途中の push が履歴から欠けていれば空を返す", () => {
    const gapped = [move(30, "head-x", "head-b"), move(10, NONE, "head-a")];

    expect(headsAt(at(15), OPEN, gapped)).toEqual([]);
  });

  it.each([
    ["履歴が空", []],
    ["付け外しより前の履歴が無い", [move(20, "head-a", "head-b")]],
  ])("%s なら空を返す", (_label, moves) => {
    expect(headsAt(at(15), OPEN, moves)).toEqual([]);
  });

  it("時刻として読めない値を拒む", () => {
    expect(() => headsAt("yesterday", OPEN, MOVES)).toThrow(/時刻を読めません: "yesterday"/);
  });
});

describe("knownPointers", () => {
  // ----- 正常系 -----
  it("すべて読めていれば順を保って返す", () => {
    expect(knownPointers(["A", "B"])).toEqual(["A", "B"]);
  });

  // ----- 異常系 -----
  it("読めないポインタが 1 つでもあれば空にする", () => {
    expect(knownPointers(["B", undefined])).toEqual([]);
  });
});

describe("judgeApproval", () => {
  // ----- 正常系 -----
  it("今の画像に付いたラベルがあれば承認とする", () => {
    const labeled = change(1, "labeled", ["B"]);

    expect(judgeApproval([labeled], "B")).toEqual({ kind: "approved", by: labeled });
  });

  it("外した後に付け直せば承認とする", () => {
    const again = change(3, "labeled", ["B"]);
    const changes = [again, change(2, "unlabeled", ["B"]), change(1, "labeled", ["A"])];

    expect(judgeApproval(changes, "B")).toEqual({ kind: "approved", by: again });
  });

  it("画像を取り込んだ PR の承認を引き継ぐ", () => {
    const introduced = change(2, "labeled", ["B"], 2);

    expect(judgeApproval([change(1, "labeled", ["A"]), introduced], "B")).toEqual({
      kind: "approved",
      by: introduced,
    });
  });

  it("別の画像の時点で外したことは、今の画像の承認を取り消さない", () => {
    const introduced = change(1, "labeled", ["B"], 2);

    expect(judgeApproval([introduced, change(2, "unlabeled", ["A"])], "B")).toEqual({
      kind: "approved",
      by: introduced,
    });
  });

  it("同じ秒の付け外しは id の順に読む", () => {
    const removed = { ...change(1, "unlabeled", ["B"]), at: at(5) };
    const added = { ...change(2, "labeled", ["B"]), at: at(5) };

    expect(judgeApproval([added, removed], "B")).toEqual({ kind: "approved", by: added });
  });

  it("取り消しの後に別の PR で付け直せば承認とする", () => {
    const again = change(3, "labeled", ["B"], 2);
    const changes = [change(1, "labeled", ["B"]), change(2, "unlabeled", ["B"], 3), again];

    expect(judgeApproval(changes, "B")).toEqual({ kind: "approved", by: again });
  });

  // ----- 異常系 -----
  it("承認の前後に取り外しがあれば、後の取り外しで取り消しとする", () => {
    const removed = change(3, "unlabeled", ["B"], 3);
    const changes = [change(1, "unlabeled", ["B"], 2), change(2, "labeled", ["B"]), removed];

    expect(judgeApproval(changes, "B")).toEqual({ kind: "withdrawn", by: removed });
  });

  it("id の大小より時刻の順を優先して読む", () => {
    const labeled = { ...change(2, "labeled", ["B"]), at: at(1) };
    const removed = { ...change(1, "unlabeled", ["B"]), at: at(2) };

    expect(judgeApproval([labeled, removed], "B")).toEqual({ kind: "withdrawn", by: removed });
  });

  it("取り消しの後に別の画像へ付いたラベルがあれば、最後のラベルを理由に示す", () => {
    const latest = change(3, "labeled", ["A"], 3);
    const changes = [change(1, "unlabeled", ["B"], 2), change(2, "labeled", ["A"]), latest];

    expect(judgeApproval(changes, "B")).toEqual({ kind: "other-images", by: latest });
  });

  it("時刻として読めない付け外しを拒む", () => {
    const broken = { ...change(1, "labeled", ["B"]), at: "yesterday" };

    expect(() => judgeApproval([broken, change(2, "unlabeled", ["B"])], "B")).toThrow(
      /時刻を読めません/,
    );
  });

  it("ラベルの履歴が無ければ承認なしとする", () => {
    expect(judgeApproval([], "B")).toEqual({ kind: "missing" });
  });

  it("別の画像の時点で外しただけなら承認なしとする", () => {
    const changes = [change(1, "labeled", ["A"]), change(2, "unlabeled", ["A"])];

    expect(judgeApproval(changes, "B")).toEqual({ kind: "missing" });
  });

  it("承認の後に画像が変わっていれば別の画像への承認とする", () => {
    const labeled = change(1, "labeled", ["A"]);

    expect(judgeApproval([labeled], "B")).toEqual({ kind: "other-images", by: labeled });
  });

  it("承認の後にラベルを外せば取り消しとする", () => {
    const removed = change(2, "unlabeled", ["B"]);

    expect(judgeApproval([change(1, "labeled", ["B"]), removed], "B")).toEqual({
      kind: "withdrawn",
      by: removed,
    });
  });

  it("別の PR で後から外しても取り消しとする", () => {
    const removed = change(2, "unlabeled", ["B"], 2);

    expect(judgeApproval([change(1, "labeled", ["B"]), removed], "B")).toEqual({
      kind: "withdrawn",
      by: removed,
    });
  });

  it("取り消した画像は、別の画像へ付けたラベルを挟んで戻しても承認に戻らない", () => {
    const removed = change(3, "unlabeled", ["A"]);
    const changes = [
      change(1, "labeled", ["A"], 2),
      change(2, "labeled", ["A"]),
      removed,
      change(4, "labeled", ["B"]),
    ];

    expect(judgeApproval(changes, "A")).toEqual({ kind: "withdrawn", by: removed });
  });

  it("ラベルが残っていなければ、過去に同じ画像を承認していても承認としない", () => {
    const changes = [change(1, "labeled", ["A"]), change(2, "unlabeled", ["B"])];

    expect(judgeApproval(changes, "A")).toEqual({ kind: "missing" });
  });

  it("どの画像の時点か分からない取り外しは取り消しとする", () => {
    const removed = change(2, "unlabeled", [], 2);

    expect(judgeApproval([change(1, "labeled", ["B"]), removed], "B")).toEqual({
      kind: "withdrawn",
      by: removed,
    });
  });

  it("push と同じ秒の取り外しは、片方が今の画像なら取り消しとする", () => {
    const removed = change(2, "unlabeled", ["A", "B"], 2);

    expect(judgeApproval([change(1, "labeled", ["B"]), removed], "B")).toEqual({
      kind: "withdrawn",
      by: removed,
    });
  });

  it.each([
    ["分からない", []],
    ["今の画像かどうか決まらない", ["A", "B"]],
  ])("どの画像に付いたかが%sラベルは承認としない", (_label, pointers) => {
    const labeled = change(1, "labeled", pointers);

    expect(judgeApproval([labeled], "B")).toEqual({ kind: "undetermined", by: labeled });
  });
});

describe("describeVerdict", () => {
  const by = change(7, "labeled", ["B"], 42);

  // ----- 正常系 -----
  it("承認した PR と時刻を示す", () => {
    expect(describeVerdict({ kind: "approved", by })).toBe(
      "✅ #42 で 2026-12-26T00:07:00Z に、今の基準画像が承認されています。",
    );
  });

  // ----- 異常系 -----
  it.each<[string, Verdict, RegExp]>([
    [
      "取り消し",
      { kind: "withdrawn", by },
      /^❌ .*#42 で 2026-12-26T00:07:00Z .*取り消されています.*付け直して/,
    ],
    [
      "別の画像",
      { kind: "other-images", by },
      /^❌ #42 .*2026-12-26T00:07:00Z.*別の基準画像.*一度外して付け直して/,
    ],
    [
      "不明",
      { kind: "undetermined", by },
      /^❌ #42 .*2026-12-26T00:07:00Z.*決められません.*一度外して付け直して/,
    ],
    ["承認なし", { kind: "missing" }, /^❌ 基準画像が変わっています.*ラベルを付けて/],
  ])("%s は理由と次の操作を示す", (_label, verdict, expected) => {
    expect(describeVerdict(verdict)).toMatch(expected);
  });
});
