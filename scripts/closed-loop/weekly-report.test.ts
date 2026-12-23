import { describe, expect, it } from "vitest";

import type { Observation } from "./observation";
import { resolvePeriod } from "./period";
import { clusterIssues, type FeedbackIssue, reevaluations } from "./score";
import {
  NO_ISSUES_MESSAGE,
  REEVALUATION_NOTE,
  reportWeekly,
  type WeeklyInput,
} from "./weekly-report";

const PERIOD = resolvePeriod("2026-09-01", "2026-09-07", 0);

function observationOf(over: Partial<Observation> = {}): Observation {
  return { windowId: "w1-x", openedAt: 0, closedAt: 100, phases: [], ...over };
}

function issueOf(number: number, over: Partial<FeedbackIssue> = {}): FeedbackIssue {
  return { number, labels: [], observation: observationOf(), sections: {}, ...over };
}

function reportOf(issues: readonly FeedbackIssue[], over: Partial<WeeklyInput> = {}) {
  return reportWeekly({
    period: PERIOD,
    issues,
    clusters: clusterIssues(issues),
    reevaluated: [],
    unmatched: [],
    waiting: [],
    unparsed: 0,
    ...over,
  });
}

describe("NO_ISSUES_MESSAGE", () => {
  // ----- 正常系 -----
  it("0 件が「問題なし」ではないことを述べる", () => {
    expect(NO_ISSUES_MESSAGE).toContain("ここでは分かりません");
  });
});

describe("REEVALUATION_NOTE", () => {
  // ----- 正常系 -----
  it("決めるのが人であることを述べる", () => {
    expect(REEVALUATION_NOTE).toContain("人が決める");
  });
});

describe("reportWeekly", () => {
  // ----- 正常系 -----
  it("期間と件数を先頭に出す", () => {
    const lines = reportOf([issueOf(1)]);

    expect(lines[0]).toBe("期間 2026-09-01 〜 2026-09-07");
    expect(lines[1]).toBe("所見 1 件");
  });

  it("検討課題に、順位と改善案そのものを並べる", () => {
    const lines = reportOf([
      issueOf(1, {
        labels: ["feedback/skill", "improvement/prompt1"],
        sections: { 改善案: "commit スキルへ寄せる" },
      }),
    ]);

    expect(lines.some((line) => line.includes("skill  件数1"))).toBe(true);
    expect(lines.some((line) => line.includes("#1 commit スキルへ寄せる"))).toBe(true);
  });

  it("測り直しに、決めるのが人であることを添える", () => {
    const lines = reportOf([issueOf(1)], {
      reevaluated: [
        {
          key: "skill",
          landedIssue: 5,
          landedAt: 0,
          recurred: [6],
          missingClose: [7],
          undated: [],
          due: true,
        },
      ],
    });

    expect(lines.some((line) => line.includes("#5 を 1970-01-01 にクローズ → 再発 #6"))).toBe(true);
    expect(lines.some((line) => line.includes("再発判定不能（窓終了時刻なし） #7"))).toBe(true);
    expect(lines).toContain(`  ${REEVALUATION_NOTE}`);
  });

  it("判定の時期が来ていない測り直しに、その旨を添える", () => {
    const lines = reportOf([issueOf(1)], {
      reevaluated: [
        {
          key: "skill",
          landedIssue: 5,
          landedAt: 0,
          recurred: [],
          missingClose: [],
          undated: [],
          due: false,
        },
      ],
    });

    expect(lines.some((line) => line.includes("再発なし（判定はまだ早い）"))).toBe(true);
  });

  it("マージまでの経過時間がほかの観測区間の合計を上回る窓を挙げる", () => {
    const lines = reportOf([issueOf(1)], { waiting: [1, 2] });

    expect(lines).toContain(
      "PR 公開からマージまでの経過時間が、ほかの観測区間の合計を上回る窓: #1 #2",
    );
    expect(lines).toContain("  レビューからマージまでの進め方を確認する目安");
  });

  it("窓ごとの実測を並べる", () => {
    const lines = reportOf([
      issueOf(1, {
        observation: observationOf({
          toolCalls: 200,
          toolFailures: 20,
          interrupts: 3,
          phases: [{ from: "prOpenedAt", to: "mergedAt", sec: 600 }],
        }),
      }),
    ]);

    expect(lines.some((line) => line.includes("失敗10.0% 中断3 PR 公開からマージまで 10 分"))).toBe(
      true,
    );
  });

  // ----- 異常系 -----
  it("0 件を「問題なし」へ倒さない", () => {
    expect(reportOf([])).toEqual([
      "期間 2026-09-01 〜 2026-09-07",
      "所見 0 件",
      `⚠ ${NO_ISSUES_MESSAGE}`,
    ]);
  });

  it("週内所見も着地もないときに照合不能の理由と番号を報告する", () => {
    const history = [
      issueOf(1, { labels: ["feedback/ci"] }),
      issueOf(2, { observation: observationOf({ closedAt: null }), createdAt: PERIOD.from - 1 }),
      issueOf(3, {
        labels: ["feedback/ci", "improvement/"],
        observation: observationOf({ closedAt: null }),
      }),
    ];
    const lines = reportOf([], reevaluations(history, PERIOD.to));
    expect(lines).toContain(`⚠ ${NO_ISSUES_MESSAGE}`);
    expect(lines).toContain("  再発判定不能（改善キーなし） #1");
    expect(lines).toContain("  再発判定不能（未分類、窓終了時刻なし） #2");
    expect(lines).toContain("  再発判定不能（改善キー不正、期間不明） #3");
    expect(lines.join("\n")).not.toContain("再発なし");
  });

  it("所見0件でも注意と再計測を併記し、判定時期を改善ごとに示す", () => {
    const history = [
      issueOf(5, {
        labels: ["feedback/skill", "improvement/prompt1"],
        resolvedAt: PERIOD.to - 14 * 86_400,
        completed: true,
      }),
      issueOf(6, {
        labels: ["feedback/tooling", "improvement/tool1"],
        resolvedAt: PERIOD.to,
        completed: true,
      }),
      issueOf(7, {
        labels: ["feedback/skill", "improvement/prompt1"],
        observation: observationOf({ closedAt: PERIOD.to }),
        createdAt: PERIOD.to + 1,
      }),
      issueOf(8, {
        labels: ["feedback/tooling", "improvement/tool1"],
        observation: observationOf({ closedAt: null }),
        createdAt: PERIOD.to + 1,
      }),
    ];
    const lines = reportOf([], { ...reevaluations(history, PERIOD.to) });

    expect(lines).toContain("所見 0 件");
    expect(lines).toContain(`⚠ ${NO_ISSUES_MESSAGE}`);
    expect(lines).toContain("測り直し（着地から 14 日後に判定する）");
    expect(lines).toContain(
      "  improvement/prompt1  #5 を 2026-08-24 にクローズ → 再発 #7（判定時期に到達）",
    );
    expect(lines).toContain(
      "  improvement/tool1  #6 を 2026-09-07 にクローズ → 確認できた再発なし（判定はまだ早い）",
    );
    expect(lines).toContain(`  ${REEVALUATION_NOTE}`);
    expect(lines).not.toContain("窓ごとの実測");
  });

  it("本文が読めない件数と時刻が欠けた番号を分け、欠測だけのときは再発なしと断定しない", () => {
    const history = [
      issueOf(1, {
        labels: ["feedback/skill", "improvement/prompt1"],
        resolvedAt: PERIOD.from - 100,
        completed: true,
      }),
      issueOf(2, {
        labels: ["feedback/skill", "improvement/prompt1"],
        createdAt: PERIOD.from - 1,
        observation: observationOf({ closedAt: null }),
      }),
      issueOf(3, {
        labels: ["feedback/skill", "improvement/prompt1"],
        observation: observationOf({ closedAt: null }),
      }),
    ];
    const lines = reportOf([], { ...reevaluations(history, PERIOD.to), unparsed: 2 });
    const row = lines.find((line) => line.includes("#1 を"));

    expect(lines[1]).toBe("所見 0 件（観測を読めず 2 件）");
    expect(row).toContain("再発判定不能（窓終了時刻なし） #2");
    expect(row).toContain("期間不明（窓終了・投稿時刻なし） #3");
    expect(row).not.toContain("再発なし");
  });

  it("読めなかった issue の数を出す", () => {
    expect(reportOf([issueOf(1)], { unparsed: 2 })[1]).toBe("所見 1 件（観測を読めず 2 件）");
  });

  it("観測できていない値を「—」で出す", () => {
    const lines = reportOf([issueOf(1)]);

    expect(lines.some((line) => line.includes("失敗— 中断— PR 公開からマージまで —"))).toBe(true);
  });

  it("反復と単発を書き分ける", () => {
    const lines = reportOf([], {
      issues: [issueOf(1)],
      clusters: [
        {
          key: "skill/commit",
          score: 10,
          frequency: 1,
          impact: 0,
          humanIntervention: 0,
          recurrence: 1,
          isRecurring: true,
          issues: [1],
        },
        {
          key: "tool/bash",
          score: 5,
          frequency: 1,
          impact: 0,
          humanIntervention: 0,
          recurrence: 0,
          isRecurring: false,
          issues: [2],
        },
      ],
    });

    // どちらの語が在るかではなく、どちらの束に付いているかを見る。別々に数えると、
    // 三項を反転しても相手の行に両方の語が出るので落ちない。
    expect(lines.find((line) => line.includes("skill/commit"))).toContain("反復");
    expect(lines.find((line) => line.includes("tool/bash"))).toContain("単発");
  });

  it("所見が在っても束が無ければ、束の節を出さない", () => {
    const lines = reportOf([], { issues: [issueOf(1)], clusters: [] });

    expect(lines.some((line) => line.startsWith("  ["))).toBe(false);
  });
});
