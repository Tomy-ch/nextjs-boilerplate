import { describe, expect, it } from "vitest";

import type { Observation } from "./observation";
import { resolvePeriod } from "./period";
import {
  clusterIssues,
  clusterKey,
  DEFAULT_WEIGHTS,
  type FeedbackIssue,
  failureRate,
  labelsToKinds,
  mergeWaitSec,
  REEVALUATION_DAYS,
  reevaluations,
  UNCLASSIFIED,
  waitDominated,
} from "./score";

const DAY = 86_400;

function observationOf(over: Partial<Observation> = {}): Observation {
  return { windowId: "w1-x", openedAt: 0, closedAt: 100, phases: [], ...over };
}

function issueOf(number: number, over: Partial<FeedbackIssue> = {}): FeedbackIssue {
  return {
    number,
    labels: [],
    observation: observationOf(),
    sections: {},
    ...over,
  };
}

describe("UNCLASSIFIED", () => {
  // ----- 正常系 -----
  it("分類の名前と衝突しない", () => {
    expect(labelsToKinds([`feedback/${UNCLASSIFIED}`])).toEqual([]);
  });
});

describe("labelsToKinds", () => {
  // ----- 正常系 -----
  it("接頭辞の付いたラベルを分類にする", () => {
    expect(labelsToKinds(["feedback", "feedback/skill", "feedback/ci"])).toEqual(["skill", "ci"]);
  });

  // ----- 異常系 -----
  it("知らない分類を捨てる", () => {
    expect(labelsToKinds(["feedback/未知", "bug"])).toEqual([]);
  });
});

describe("DEFAULT_WEIGHTS", () => {
  // ----- 正常系 -----
  it("人の介入と再発を、件数より高く置く", () => {
    expect(DEFAULT_WEIGHTS.humanIntervention).toBeGreaterThan(DEFAULT_WEIGHTS.frequency);
    expect(DEFAULT_WEIGHTS.recurrence).toBeGreaterThan(DEFAULT_WEIGHTS.frequency);
  });
});

describe("failureRate", () => {
  // ----- 正常系 -----
  it("失敗を呼び出しで割る", () => {
    expect(failureRate(observationOf({ toolCalls: 200, toolFailures: 20 }))).toBeCloseTo(0.1);
  });

  // ----- 異常系 -----
  it("観測できていなければ undefined を返す", () => {
    expect(failureRate(observationOf({ toolFailures: 20 }))).toBeUndefined();
    expect(failureRate(observationOf({ toolCalls: 0, toolFailures: 0 }))).toBeUndefined();
  });
});

describe("mergeWaitSec", () => {
  // ----- 正常系 -----
  it("PR を開いてからマージまでの区間を取り出す", () => {
    const observation = observationOf({
      phases: [
        { from: "openedAt", to: "prOpenedAt", sec: 100 },
        { from: "prOpenedAt", to: "mergedAt", sec: 900 },
      ],
    });

    expect(mergeWaitSec(observation)).toBe(900);
  });

  it("公開後レビューで分かれた2区間を合計する", () => {
    expect(
      mergeWaitSec(
        observationOf({
          phases: [
            { from: "prOpenedAt", to: "reviewStartedAt", sec: 500 },
            { from: "reviewStartedAt", to: "mergedAt", sec: 300 },
          ],
        }),
      ),
    ).toBe(800);
  });

  // ----- 異常系 -----
  it("その区間が無ければ undefined を返す", () => {
    expect(mergeWaitSec(observationOf())).toBeUndefined();
  });

  it.each([
    { afterReview: [] },
    { afterReview: [{ from: "commitAt", to: "mergedAt", sec: 300 }] },
    { afterReview: [{ from: "reviewStartedAt", to: "closedAt", sec: 300 }] },
    { afterReview: [{ from: "reviewStartedAt", to: "mergedAt", sec: -10 }] },
  ])("連続した有効なマージ区間が無ければ待ち時間を出さない %#", ({ afterReview }) => {
    expect(
      mergeWaitSec(
        observationOf({
          phases: [{ from: "prOpenedAt", to: "reviewStartedAt", sec: 500 }, ...afterReview],
        }),
      ),
    ).toBeUndefined();
  });
});

describe("clusterKey", () => {
  // ----- 正常系 -----
  it("分類を並べ替えて鍵にする", () => {
    expect(clusterKey(issueOf(1, { labels: ["feedback/skill", "feedback/ci"] }))).toBe("ci+skill");
  });

  it("分類が無ければ、まとめる鍵へ落とす", () => {
    expect(clusterKey(issueOf(1))).toBe(UNCLASSIFIED);
  });
});

describe("clusterIssues", () => {
  // ----- 正常系 -----
  it("同じ鍵をまとめ、点の高い順に並べる", () => {
    const clusters = clusterIssues([
      issueOf(1, {
        labels: ["feedback/skill", "improvement/prompt1"],
        observation: observationOf({ toolFailures: 1 }),
      }),
      issueOf(2, {
        labels: ["feedback/skill", "improvement/prompt1"],
        observation: observationOf({ interrupts: 3 }),
      }),
      issueOf(3, { labels: ["feedback/ci"] }),
    ]);

    expect(clusters[0]?.key).toBe("skill");
    expect(clusters[0]?.issues).toEqual([1, 2]);
    expect(clusters[0]?.isRecurring).toBe(true);
    // 件数 2 + 影響 1*2 + 介入 3*3 + 再発 1*4 = 17
    expect(clusters[0]?.score).toBe(17);
    expect(clusters[1]?.key).toBe("ci");
  });

  it("重みを差し替えられる", () => {
    const clusters = clusterIssues(
      [issueOf(1, { labels: ["feedback/skill", "improvement/prompt1"] })],
      {
        frequency: 10,
        impact: 0,
        humanIntervention: 0,
        recurrence: 0,
      },
    );

    expect(clusters[0]?.score).toBe(10);
  });

  // ----- 異常系 -----
  it("issue が無ければ空にする", () => {
    expect(clusterIssues([])).toEqual([]);
  });

  it("観測できていない値を 0 として数える", () => {
    const clusters = clusterIssues([
      issueOf(1, { labels: ["feedback/skill", "improvement/prompt1"] }),
    ]);

    expect(clusters[0]?.impact).toBe(0);
    expect(clusters[0]?.humanIntervention).toBe(0);
  });

  it("点が並んだら鍵の順で決める", () => {
    // 入力の順（tooling → skill）と鍵の順（skill → tooling）を食い違わせる。揃えると、
    // 安定ソートが入力の順をそのまま返すので、鍵で決めているかどうかが出力に現れない。
    const found = clusterIssues([
      issueOf(1, { labels: ["feedback/tooling", "improvement/tool1"] }),
      issueOf(2, { labels: ["feedback/skill", "improvement/prompt1"] }),
    ]);

    expect(found.map((cluster) => cluster.key)).toEqual(["skill", "tooling"]);
  });
});

describe("waitDominated", () => {
  const dominated = issueOf(1, {
    observation: observationOf({
      phases: [
        { from: "openedAt", to: "prOpenedAt", sec: 100 },
        { from: "prOpenedAt", to: "mergedAt", sec: 900 },
      ],
    }),
  });

  // ----- 正常系 -----
  it("待ちが実装の時間を上回る窓を挙げる", () => {
    expect(waitDominated([dominated])).toEqual([1]);
  });

  it("公開からレビューまでをマージ待ちと作業時間に二重計上しない", () => {
    expect(
      waitDominated([
        issueOf(8, {
          observation: observationOf({
            phases: [
              { from: "openedAt", to: "prOpenedAt", sec: 600 },
              { from: "prOpenedAt", to: "reviewStartedAt", sec: 500 },
              { from: "reviewStartedAt", to: "mergedAt", sec: 300 },
            ],
          }),
        }),
      ]),
    ).toEqual([8]);
  });

  it("公開前に始まったレビューはマージまでの時間と別に集計する", () => {
    const beforeOpening = observationOf({
      phases: [
        { from: "openedAt", to: "commitAt", sec: 100 },
        { from: "commitAt", to: "reviewStartedAt", sec: 700 },
        { from: "reviewStartedAt", to: "prOpenedAt", sec: 50 },
        { from: "prOpenedAt", to: "mergedAt", sec: 600 },
      ],
    });

    expect(waitDominated([issueOf(10, { observation: beforeOpening })])).toEqual([]);
  });

  it.each([
    { beforePr: 20, expected: [11, 12] },
    { beforePr: 80, expected: [] },
  ])(
    "旧形式でもコミットから公開までが $beforePr 秒の窓を同じように判定する",
    ({ beforePr, expected }) => {
      const legacy = observationOf({
        phases: [
          { from: "openedAt", to: "commitAt", sec: 10 },
          { from: "commitAt", to: "reviewStartedAt", sec: beforePr + 40 },
          { from: "reviewStartedAt", to: "prOpenedAt", sec: -40 },
          { from: "prOpenedAt", to: "mergedAt", sec: 70 },
          { from: "mergedAt", to: "closedAt", sec: 0 },
        ],
      });
      const chronological = observationOf({
        phases: [
          { from: "openedAt", to: "commitAt", sec: 10 },
          { from: "commitAt", to: "prOpenedAt", sec: beforePr },
          { from: "prOpenedAt", to: "reviewStartedAt", sec: 40 },
          { from: "reviewStartedAt", to: "mergedAt", sec: 30 },
          { from: "mergedAt", to: "closedAt", sec: 0 },
        ],
      });

      expect(
        waitDominated([
          issueOf(11, { observation: legacy }),
          issueOf(12, { observation: chronological }),
        ]),
      ).toEqual(expected);
    },
  );

  // ----- 異常系 -----
  it("実装のほうが長ければ挙げない", () => {
    const worked = issueOf(2, {
      observation: observationOf({
        phases: [
          { from: "openedAt", to: "prOpenedAt", sec: 5000 },
          { from: "prOpenedAt", to: "mergedAt", sec: 900 },
        ],
      }),
    });

    expect(waitDominated([worked])).toEqual([]);
  });

  it("待ちを観測できていなければ挙げない", () => {
    expect(waitDominated([issueOf(3)])).toEqual([]);
  });

  it("番号を昇順に並べて返す", () => {
    const waiting = observationOf({
      phases: [
        { from: "prOpenedAt", to: "mergedAt", sec: 900 },
        { from: "implStartedAt", to: "commitAt", sec: 10 },
      ],
    });

    expect(
      waitDominated([issueOf(9, { observation: waiting }), issueOf(2, { observation: waiting })]),
    ).toEqual([2, 9]);
  });
});

describe("REEVALUATION_DAYS", () => {
  // ----- 正常系 -----
  it("1 週間より長い", () => {
    expect(REEVALUATION_DAYS).toBeGreaterThan(7);
  });
});

describe("reevaluations", () => {
  const labels = ["feedback/skill", "improvement/prompt1"];
  const landed = issueOf(1, { labels, resolvedAt: 1000 * DAY, completed: true });
  const period = resolvePeriod("2026-09-01", "2026-09-07", 0);
  const at = period.to - 14 * DAY;
  const change = issueOf(10, { labels, resolvedAt: at, completed: true });

  function measured(issues: readonly FeedbackIssue[], end: number) {
    return reevaluations(issues, end).reevaluated;
  }

  function finding(number: number, closedAt: number | null, createdAt?: number) {
    return issueOf(number, {
      labels,
      observation: observationOf({ closedAt }),
      ...(createdAt === undefined ? {} : { createdAt }),
    });
  }

  // ----- 正常系 -----
  it("分類の増減をまたいで同じ改善だけを照合し、順位は分類で束ねる", () => {
    const key = "improvement/cache-fix";
    const original = { ...change, labels: ["feedback/tooling", key] };
    const added = { ...finding(11, at + 1), labels: [key, "feedback/tooling", "feedback/ci"] };
    const removed = { ...finding(12, at + 2), labels: ["feedback/ci", key] };
    const other = { ...finding(13, at + 3), labels: ["feedback/tooling", "improvement/cache2"] };
    const history = [original, added, removed, other];
    const result = reevaluations(history, period.to);

    expect(result.reevaluated).toHaveLength(1);
    expect(result.reevaluated[0]).toMatchObject({ key, landedIssue: 10, recurred: [11, 12] });
    expect(result.unmatched).toEqual([]);
    expect(clusterIssues(history)[0]).toMatchObject({ key: "tooling", issues: [10, 13] });
  });

  it("キーのない過去の所見は人が同じキーを付けた後に照合できる", () => {
    const old = { ...change, labels: ["feedback/skill"] };
    const next = finding(11, at + 1);
    expect(reevaluations([old, next], period.to)).toEqual({
      reevaluated: [],
      unmatched: [{ number: 10, reason: "改善キーなし", timing: "窓終了" }],
    });
    expect(measured([{ ...old, labels }, next], period.to)[0]?.recurred).toEqual([11]);
  });

  it("着地後に閉じた同じ鍵の窓を、再発として並べる", () => {
    const found = measured([landed, finding(2, 1001 * DAY)], 1020 * DAY);

    expect(found).toEqual([
      {
        key: "improvement/prompt1",
        landedIssue: 1,
        landedAt: 1000 * DAY,
        recurred: [2],
        missingClose: [],
        undated: [],
        due: true,
      },
    ]);
  });

  it("着地から14日を経過した秒に判定時期を迎える", () => {
    expect(measured([change], period.to - 1)[0]?.due).toBe(false);
    expect(measured([change], period.to)[0]?.due).toBe(true);
  });

  it("終了同秒の完了を含め、翌秒の完了で上書きしない", () => {
    const last = issueOf(11, { labels, resolvedAt: period.to, completed: true });
    const future = issueOf(12, { labels, resolvedAt: period.to + 1, completed: true });

    expect(measured([change, last, future], period.to)[0]?.landedIssue).toBe(11);
    expect(measured([future], period.to)).toEqual([]);
  });

  it("着地後から期間末までの窓を、週初より前や投稿が翌週のものも含めて数える", () => {
    const found = measured(
      [
        change,
        finding(11, at - 1, period.from),
        finding(12, at, period.from),
        finding(13, at + 1, at + 2),
        finding(14, period.to, period.to + 1),
        finding(15, period.to + 1, period.to + 2),
        { ...finding(16, period.from, period.from), resolvedAt: period.to + 1, completed: true },
      ],
      period.to,
    );

    expect(found[0]?.landedIssue).toBe(10);
    expect(found[0]?.recurred).toEqual([13, 14, 16]);
  });

  it("着地自身を再発に数えない", () => {
    const self = { ...change, observation: observationOf({ closedAt: at + 1 }) };

    expect(measured([self], period.to)[0]?.recurred).toEqual([]);
  });

  it("窓の終了時刻がない所見と投稿時刻もない所見を、確定した再発と区別する", () => {
    const found = measured(
      [
        change,
        finding(11, null, at),
        finding(14, null, period.to),
        finding(13, null, at + 1),
        finding(15, null, period.to + 1),
        finding(18, null),
        finding(17, null),
        finding(19, period.to),
      ],
      period.to,
    );

    expect(found[0]?.recurred).toEqual([19]);
    expect(found[0]?.missingClose).toEqual([13, 14]);
    expect(found[0]?.undated).toEqual([17, 18]);
  });

  it("最後に閉じられたものを着地とする", () => {
    const found = measured(
      [landed, issueOf(3, { labels, resolvedAt: 1002 * DAY, completed: true })],
      1020 * DAY,
    );

    expect(found[0]?.landedIssue).toBe(3);
  });

  // ----- 異常系 -----
  it.each([
    [["improvement/prompt1"], "未分類"],
    [["feedback/unknown", "improvement/prompt1"], "未分類"],
    [["feedback/skill"], "改善キーなし"],
    [["feedback/skill", "improvements/prompt1", "x/improvement/prompt1"], "改善キーなし"],
    [["feedback/skill", "improvement/"], "改善キー不正"],
    [["feedback/skill", "improvement/a--b"], "改善キー不正"],
    [["feedback/skill", "improvement/ABC"], "改善キー不正"],
    [["feedback/skill", "improvement/a/extra"], "改善キー不正"],
    [[...labels, "improvement/other"], "改善キー複数"],
    [[...labels, "improvement/"], "改善キー複数"],
  ] as const)("照合できないラベル %j の所見を再発にも着地にも含めない", (invalid, reason) => {
    const next = { ...finding(11, at + 1), labels: invalid };
    const result = reevaluations([change, next], period.to);
    expect(result.reevaluated[0]?.recurred).toEqual([]);
    expect(result.unmatched).toEqual([{ number: 11, reason, timing: "窓終了" }]);
    expect(measured([{ ...change, labels: invalid }], period.to)).toEqual([]);
  });

  it("照合不能でも期間末までの窓を残し、終了欠測と期間不明を区別する", () => {
    const history = [
      finding(8, null),
      finding(7, null, period.to + 1),
      finding(6, null, period.to),
      finding(5, period.to + 1, period.to),
      { ...finding(4, period.to, period.to + 1), completed: true, resolvedAt: period.to + 2 },
    ].map((issue) => ({ ...issue, labels: ["feedback/ci"] }));
    expect(reevaluations(history, period.to).unmatched).toEqual([
      { number: 4, reason: "改善キーなし", timing: "窓終了" },
      { number: 6, reason: "改善キーなし", timing: "窓終了時刻なし" },
      { number: 8, reason: "改善キーなし", timing: "期間不明" },
    ]);
  });

  it("着地が無い鍵を挙げない", () => {
    expect(measured([issueOf(1, { labels })], 1020 * DAY)).toEqual([]);
  });

  it("畳み込みで閉じたものを着地としない", () => {
    expect(
      measured([issueOf(1, { labels, resolvedAt: 1000 * DAY, completed: false })], 1020 * DAY),
    ).toEqual([]);
  });

  it("分類の無い issue を、再発の判定に使わない", () => {
    expect(measured([issueOf(1, { resolvedAt: 1000 * DAY, completed: true })], 1020 * DAY)).toEqual(
      [],
    );
  });

  it("着地より前に閉じた窓を再発に数えない", () => {
    expect(measured([landed, finding(2, 999 * DAY)], 1020 * DAY)[0]?.recurred).toEqual([]);
  });

  it("再発の番号を昇順に並べる", () => {
    const found = measured([landed, finding(9, 1002 * DAY), finding(3, 1001 * DAY)], 1100 * DAY);

    expect(found[0]?.recurred).toEqual([3, 9]);
  });

  it("再発の数が並んだら鍵の順で決める", () => {
    const other = issueOf(2, {
      labels: ["feedback/tooling", "improvement/tool1"],
      resolvedAt: 1000 * DAY,
      completed: true,
    });
    // 入力順を保つだけの実装を検出するため、改善キーの降順で渡す。
    const found = measured(
      [
        other,
        landed,
        { ...finding(6, 1001 * DAY), labels: ["feedback/tooling", "improvement/tool1"] },
        finding(5, 1001 * DAY),
      ],
      1100 * DAY,
    );

    expect(found.map((item) => item.key)).toEqual(["improvement/prompt1", "improvement/tool1"]);
  });
});
