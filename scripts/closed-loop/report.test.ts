import { describe, expect, it } from "vitest";
import { parseTranscript } from "./events";
import { NO_WINDOWS_MESSAGE, type WindowMarks } from "./phases";
import {
  NO_TRANSCRIPT_MESSAGE,
  reportAll,
  reportTranscript,
  reportWindow,
  reportWindowObservation,
} from "./report";
import { countEvents, type TranscriptCounts } from "./transcript";

function windowOf(id: string, marks: Record<string, readonly number[]>): WindowMarks {
  return { id, marks };
}

describe("reportWindow", () => {
  // ----- 正常系 -----
  it("回数・区間・所見なしを並べる", () => {
    const lines = reportWindow(
      windowOf("w1", { openedAt: [0], commitAt: [30, 40], closedAt: [90] }),
    );

    expect(lines[0]).toBe("[w1] commitAt 2 回 / reviewStartedAt 0 回");
    expect(lines).toContain("  openedAt → commitAt: 30 秒");
    expect(lines).toContain("  所見なし");
  });

  it("分と時間へ落として読ませる", () => {
    const lines = reportWindow(windowOf("w1", { openedAt: [0], closedAt: [7200] }));

    expect(lines).toContain("  openedAt → closedAt: 2.0 時間");
  });

  // ----- 異常系 -----
  it("区間を作れない窓はそう述べる", () => {
    expect(reportWindow(windowOf("w1", { openedAt: [0] }))).toContain(
      "  区間なし（打刻が 1 つ以下）",
    );
  });

  it("所見が在るときは所見なしと書かない", () => {
    const lines = reportWindow(windowOf("w1", { openedAt: [0], commitAt: [10] }));

    expect(lines).not.toContain("  所見なし");
    expect(lines.some((line) => line.includes("窓が開いたまま"))).toBe(true);
  });
});

describe("reportAll", () => {
  // ----- 正常系 -----
  it("閉じた窓と開いたままの窓を数える", () => {
    const lines = reportAll([
      windowOf("w1", { openedAt: [0], closedAt: [10] }),
      windowOf("w2", { openedAt: [0] }),
    ]);

    expect(lines[0]).toBe("窓: 2 件（閉じた窓 1 件 / 開いたまま 1 件）");
  });

  // ----- 異常系 -----
  it("0 件を「異常なし」へ倒さない", () => {
    expect(reportAll([])).toEqual([`⚠ ${NO_WINDOWS_MESSAGE}`]);
  });
});

describe("reportTranscript", () => {
  const counts: TranscriptCounts = countEvents(
    parseTranscript([
      JSON.stringify({
        type: "user",
        message: { content: [{ type: "tool_use", name: "Skill", input: { skill: "commit" } }] },
      }),
    ]),
  );

  // ----- 正常系 -----
  it("観測範囲と起動を並べる", () => {
    const lines = reportTranscript(counts, {
      events: 10,
      windows: 3,
      declared: ["commit"],
      never: [],
    });

    expect(lines).toContain("Claude Code の観測対象: 出来事 10 件 / 閉じた窓 3 件");
    expect(lines).toContain("  commit: 1");
    expect(lines).toContain("一度も起動されなかったスキル: 0 本");
  });

  it("一度も起動されなかったスキルを名前で挙げる", () => {
    const lines = reportTranscript(counts, {
      events: 1,
      windows: 1,
      declared: ["commit"],
      never: ["glossary", "how-to"],
    });

    expect(lines).toContain("  glossary / how-to");
  });

  it("起動が 1 件も無ければ、そう述べる", () => {
    const lines = reportTranscript(countEvents([]), {
      events: 1,
      windows: 1,
      declared: ["commit"],
      never: [],
    });

    expect(lines).toContain("  なし");
  });

  it("宣言されていない名前は、起動の一覧に載せない", () => {
    const withBuiltin = countEvents(
      parseTranscript([
        JSON.stringify({
          type: "user",
          message: { content: "<command-name>/model</command-name>" },
        }),
      ]),
    );
    const lines = reportTranscript(withBuiltin, {
      events: 1,
      windows: 1,
      declared: ["commit"],
      never: ["commit"],
    });

    expect(lines).toContain("  なし");
    expect(lines.some((line) => line.includes("model"))).toBe(false);
  });

  it("人の発話・道具の失敗・中断を、それぞれの数で並べる", () => {
    const lines = reportTranscript(
      { ...counts, humanPrompts: 3, toolErrors: 2, interruptions: 1 },
      { events: 1, windows: 1, declared: ["commit"], never: [] },
    );

    expect(lines).toContain("人の発話 3 / 道具の失敗 2 / 中断 1");
  });

  // ----- 異常系 -----
  it("観測した出来事がない場合にスキル未使用と判定しない", () => {
    expect(reportTranscript(counts, { events: 0, windows: 0, declared: [], never: [] })).toEqual([
      "",
      `⚠ ${NO_TRANSCRIPT_MESSAGE}`,
    ]);
  });

  it("起動を多い順に並べる", () => {
    const busy: TranscriptCounts = {
      commands: { commit: 1, "submit-pr": 5 },
      tools: {},
      toolErrors: 0,
      interruptions: 0,
      humanPrompts: 2,
      firstAt: 0,
      lastAt: 10,
    };
    const lines = reportTranscript(busy, {
      events: 1,
      windows: 1,
      declared: ["commit", "submit-pr"],
      never: [],
    });

    expect(lines.indexOf("  submit-pr: 5")).toBeLessThan(lines.indexOf("  commit: 1"));
  });
});

describe("reportWindowObservation", () => {
  const closed = { windowId: "w1", openedAt: 0, closedAt: 10, phases: [] };

  it("観測済みのゼロと未計測を項目別に区別する", () => {
    expect(
      reportWindowObservation(
        {
          ...closed,
          humanPrompts: 0,
          toolCalls: 1,
          interrupts: 0,
        },
        "Codex",
      ),
    ).toBe("[w1] 記録（Codex）: 人の発話 0 / 道具の呼び出し 1 / 道具の失敗 未計測 / 中断 0");
    expect(reportWindowObservation({ ...closed, toolFailures: 0 }, "Claude Code")).toBe(
      "[w1] 記録（Claude Code）: 人の発話 未計測 / 道具の呼び出し 未計測 / 道具の失敗 0 / 中断 未計測",
    );
  });

  it("開いたままの窓を集計前と表示する", () => {
    expect(reportWindowObservation({ ...closed, closedAt: null }, "出所未確認")).toBe(
      "[w1] 記録（出所未確認）: 作業窓が開いているため集計前",
    );
  });
});
