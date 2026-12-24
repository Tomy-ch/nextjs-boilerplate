import { describe, expect, it, vi } from "vitest";

import type { WindowMarks } from "./phases";
import { parseSent, selectSendWindows, withSent } from "./sent-index";

function windowOf(id: string, marks: Record<string, readonly number[]>): WindowMarks {
  return { id, marks };
}

/** 閉じていて、段の境界を 1 つ越えた窓。 */
function closedWindow(id: string): WindowMarks {
  return windowOf(id, { openedAt: [0], commitAt: [10], closedAt: [20] });
}

describe("selectSendWindows", () => {
  it("段階未打刻でも失敗または中断を観測した窓を選ぶ", () => {
    const marks = { openedAt: [0], closedAt: [20] };
    const staged = closedWindow("staged");
    const failed = windowOf("failed", marks);
    const interrupted = windowOf("interrupted", marks);
    const quiet = windowOf("quiet", marks);
    const partial = windowOf("partial", marks);
    const unknown = windowOf("unknown", marks);
    const sent = windowOf("sent", marks);
    const open = windowOf("open", { openedAt: [0], commitAt: [10] });
    const failure = { observation: { toolFailures: 1 } };
    const interruption = { observation: { toolFailures: 0, interrupts: 1 } };
    const measure = vi
      .fn<
        (window: WindowMarks) => { observation: { toolFailures?: number; interrupts?: number } }
      >()
      .mockReturnValueOnce(failure)
      .mockReturnValueOnce(interruption)
      .mockReturnValueOnce({ observation: { toolFailures: 0, interrupts: 0 } })
      .mockReturnValueOnce({ observation: { interrupts: 0 } })
      .mockReturnValueOnce({ observation: {} });

    expect(
      selectSendWindows(
        [staged, sent, failed, interrupted, quiet, partial, unknown, open],
        { entries: [{ windowId: sent.id, issue: 8, sentAt: 30 }] },
        measure,
      ),
    ).toEqual({
      pending: [
        { window: staged },
        { window: failed, measured: failure },
        { window: interrupted, measured: interruption },
      ],
      excluded: { sent: 1, open: 1, noStumble: 1, unmeasured: 2 },
    });
    expect(measure.mock.calls).toEqual([[failed], [interrupted], [quiet], [partial], [unknown]]);
  });

  it("試行印が残る閉じた未送出の窓は観測を読まずに選ぶ", () => {
    const marks = { openedAt: [0], closedAt: [20] };
    const attempted = windowOf("attempted", marks);
    const sent = windowOf("sent", marks);
    const open = windowOf("open", { openedAt: [0] });
    const measure = vi.fn(() => ({ observation: {} }));

    expect(
      selectSendWindows(
        [attempted, sent, open],
        { entries: [{ windowId: sent.id, issue: 8, sentAt: 30 }] },
        measure,
        () => true,
      ),
    ).toEqual({
      pending: [{ window: attempted }],
      excluded: { sent: 1, open: 1, noStumble: 0, unmeasured: 0 },
    });
    expect(measure).not.toHaveBeenCalled();
  });
});

describe("parseSent", () => {
  // ----- 正常系 -----
  it("項目を読む", () => {
    const index = parseSent({ entries: [{ windowId: "w1", issue: 7, sentAt: 100 }] });

    expect(index.entries).toEqual([{ windowId: "w1", issue: 7, sentAt: 100 }]);
  });

  it("時刻が無い項目を 0 で読む", () => {
    expect(parseSent({ entries: [{ windowId: "w1", issue: 7 }] }).entries).toEqual([
      { windowId: "w1", issue: 7, sentAt: 0 },
    ]);
  });

  // ----- 異常系 -----
  it.each([undefined, "壊れている", { entries: "配列ではない" }])("読めない索引を拒む", (raw) => {
    expect(() => parseSent(raw)).toThrow(SyntaxError);
  });

  it.each([
    { entries: [null] },
    { entries: [{ windowId: "", issue: 3 }] },
    { entries: [{ windowId: "w1" }] },
    { entries: [{ windowId: "w1", issue: 0 }] },
    { entries: [{ windowId: "w1", issue: 1, sentAt: "1" }] },
    { entries: [{ windowId: "w1", issue: 1, sentAt: -1 }] },
    { entries: [{ windowId: "w1", issue: 1, sentAt: 0.5 }] },
    {
      entries: [
        { windowId: "w1", issue: 1 },
        { windowId: "w1", issue: 2 },
      ],
    },
    {
      entries: [
        { windowId: "w1", issue: 1 },
        { windowId: "w2", issue: 1 },
      ],
    },
  ])("不正または重複した項目を含む索引を拒む", (raw) => {
    expect(() => parseSent(raw)).toThrow(SyntaxError);
  });
});

describe("withSent", () => {
  it("別の窓が使用する Issue 番号は登録しない", () => {
    const existing = { entries: [{ windowId: "w1", issue: 3, sentAt: 1 }] };
    expect(() => withSent(existing, { windowId: "w2", issue: 3, sentAt: 2 })).toThrow(SyntaxError);
  });

  // ----- 正常系 -----
  it("送出済みを足す", () => {
    const index = withSent(parseSent({ entries: [] }), { windowId: "w1", issue: 3, sentAt: 1 });

    expect(index.entries).toEqual([{ windowId: "w1", issue: 3, sentAt: 1 }]);
  });

  // ----- 異常系 -----
  it("同じ窓は置き換える", () => {
    const first = withSent(parseSent({ entries: [] }), { windowId: "w1", issue: 3, sentAt: 1 });
    const second = withSent(first, { windowId: "w1", issue: 4, sentAt: 2 });

    expect(second.entries).toEqual([{ windowId: "w1", issue: 4, sentAt: 2 }]);
  });
});
