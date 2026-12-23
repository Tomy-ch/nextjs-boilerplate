import { describe, expect, it } from "vitest";

import {
  deliveryAction,
  isWindowId,
  parseCreateResponse,
  parseFailure,
  parseIssuePages,
} from "./delivery";
import { renderObservation } from "./observation";

function title(id: string): string {
  return `[feedback] 開発の窓 ${id}（2026-12-24）`;
}

function body(id: string): string {
  return renderObservation({ windowId: id, openedAt: 1, closedAt: 3, phases: [] });
}

describe("isWindowId", () => {
  it.each(["w1", "w1798030000-983af0b1"])("窓 ID %s を受け付ける", (id) => {
    expect(isWindowId(id)).toBe(true);
  });

  it.each(["w2/../../record", "w1\n", "../w1", "ほかの名前"])("窓 ID 以外を拒む", (id) => {
    expect(isWindowId(id)).toBe(false);
  });
});

describe("parseIssuePages", () => {
  it("旧形式と観測ブロックを全ページから読み、PR と無関係なタイトルを除く", () => {
    const result = parseIssuePages([
      [
        { number: 1, title: title("w1234"), body: null },
        { number: 2, title: `別件 ${title("w2")}`, body: null },
        { number: 3, title: title("w3"), body: body("w3"), pull_request: {} },
      ],
      [
        { number: 4, title: "変更されたタイトル", body: body("w123") },
        { number: 5, title: title("w5"), body: body("w6") },
      ],
    ]);
    expect([...result.numbers]).toEqual([
      ["w1234", new Set([1])],
      ["w123", new Set([4])],
    ]);
    expect([...result.conflicts]).toEqual(["w5", "w6"]);
  });

  it("空ページは正常な一覧として読む", () => {
    expect(parseIssuePages([[]]).numbers.size).toBe(0);
  });

  it("ページをまたいで同じ Issue 番号の窓 ID が変わった場合は両方を保留する", () => {
    const result = parseIssuePages([
      [{ number: 12, title: title("w1"), body: null }],
      [{ number: 12, title: title("w2"), body: null }],
    ]);
    expect([...result.conflicts]).toEqual(["w1", "w2"]);
  });

  it.each([
    { pages: [] },
    { pages: [null] },
    { pages: [[null]] },
    { pages: [[{ number: 0, title: "無効", body: null }]] },
    { pages: [[{ number: 1, body: null }]] },
    { pages: [[{ number: 1, title: "無効", body: {} }]] },
  ])("形が不明な一覧を未送信の根拠にしない", ({ pages }) => {
    expect(() => parseIssuePages(pages)).toThrow(SyntaxError);
  });
});

describe("deliveryAction", () => {
  const matches = {
    numbers: new Map([
      ["w1", new Set([4])],
      ["w2", new Set([5, 6])],
    ]),
    conflicts: new Set(["w3"]),
  };

  it("試行印があっても唯一の一致から索引を復元する", () => {
    expect(deliveryAction("w1", matches, true)).toEqual({ kind: "recover", issue: 4 });
  });

  it.each(["w2", "w3"])("照合が曖昧な窓 %s を保留する", (id) => {
    expect(deliveryAction(id, matches, false)).toEqual({ kind: "hold" });
  });

  it("未一致の試行済み窓を保留し、未試行の窓だけ新規作成する", () => {
    expect(deliveryAction("w4", matches, true)).toEqual({ kind: "hold" });
    expect(deliveryAction("w4", matches, false)).toEqual({ kind: "create" });
  });
});

describe("parseFailure", () => {
  it("時刻と既知の分類だけを読む", () => {
    expect(parseFailure("202 dependency\n")).toEqual({ at: 202, stage: "dependency" });
  });

  it.each(["", "1 unexpected", "1 launch raw secret", "bad lock", "-3 create", "1.2 lookup"])(
    "許可した形式以外を表示しない",
    (raw) => expect(parseFailure(raw)).toBeUndefined(),
  );
});

describe("parseCreateResponse", () => {
  it("作成済みの応答を宛先と照合して番号を読む", () => {
    expect(
      parseCreateResponse(
        'HTTP/2.0 201 Created\r\nContent-Type: application/json\r\n\r\n{"html_url":"https://github.com/o/r/issues/7"}',
        "o/r",
      ),
    ).toEqual({ kind: "created", issue: 7 });
  });

  it("確定したクライアントエラーだけを拒否として分類する", () => {
    expect(parseCreateResponse("HTTP/2 422 Unprocessable Entity\n\n{}", "o/r")).toEqual({
      kind: "rejected",
    });
    expect(parseCreateResponse("HTTP/2 503 Service Unavailable\n\n{}", "o/r")).toEqual({
      kind: "unknown",
    });
  });

  it.each([
    "",
    "HTTP/2 403 Forbidden",
    "HTTP/2 201 Created\n\n{",
    "HTTP/2 201 Created\n\nnull",
    'HTTP/2 201 Created\n\n{"html_url":"https://github.com/another/r/issues/7"}',
  ])("作成結果を断定できない応答を保留する", (raw) => {
    expect(parseCreateResponse(raw, "o/r")).toEqual({ kind: "unknown" });
  });
});
