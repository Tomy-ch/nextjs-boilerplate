import { zstdCompressSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { countCodexEvents, decodeCodexTranscript, isCodexTranscriptPath } from "./codex";

const window = {
  id: "session-a",
  from: 60,
  to: 120,
  ownsDirectory: (cwd: string) => cwd === "/repo" || cwd === "/repo/src",
};

const header = JSON.stringify({ type: "session_meta", payload: { id: window.id, cwd: "/repo" } });

function line(type: string, payload: object, timestamp = "1970-01-01T00:01:15.250Z"): string {
  return JSON.stringify({ timestamp, type, payload });
}

describe("isCodexTranscriptPath", () => {
  it("許可した置き場の JSONL だけを通す", () => {
    expect(isCodexTranscriptPath("/codex/sessions", "/codex/sessions/2026/run.jsonl")).toBe(true);
    expect(isCodexTranscriptPath("/codex/sessions", "/codex/sessions-other/run.jsonl")).toBe(false);
    expect(isCodexTranscriptPath("/codex/sessions", "/codex")).toBe(false);
    expect(isCodexTranscriptPath("/codex/sessions", "run.jsonl")).toBe(false);
    expect(isCodexTranscriptPath("/codex/sessions", "/codex/sessions/run.txt")).toBe(false);
  });

  it("圧縮された JSONL を通し、ほかの圧縮ファイルは通さない", () => {
    expect(isCodexTranscriptPath("/codex/sessions", "/codex/sessions/run.jsonl.zst")).toBe(true);
    expect(isCodexTranscriptPath("/codex/sessions", "/codex/sessions/run.txt.zst")).toBe(false);
    expect(isCodexTranscriptPath("/codex/sessions", "/codex/run.jsonl.zst")).toBe(false);
  });
});

describe("decodeCodexTranscript", () => {
  const text = "一行目\n二行目\n";

  // ----- 正常系 -----
  it("圧縮されていない記録をそのまま読む", () => {
    expect(decodeCodexTranscript("/codex/run.jsonl", Buffer.from(text))).toBe(text);
  });

  it("圧縮された記録を展開して読む", () => {
    expect(decodeCodexTranscript("/codex/run.jsonl.zst", zstdCompressSync(text))).toBe(text);
  });

  it("複数に分けて圧縮された記録を最後まで読む", () => {
    const parts = Buffer.concat([zstdCompressSync("一行目\n"), zstdCompressSync("二行目\n")]);
    expect(decodeCodexTranscript("/codex/run.jsonl.zst", parts)).toBe(text);
  });

  // ----- 異常系 -----
  it("展開後の大きさが上限を超えたら読まない", () => {
    const size = Buffer.byteLength(text);
    const compressed = zstdCompressSync(text);
    expect(decodeCodexTranscript("/codex/run.jsonl.zst", compressed, size)).toBe(text);
    expect(() => decodeCodexTranscript("/codex/run.jsonl.zst", compressed, size - 1)).toThrow(
      expect.objectContaining({ code: "ERR_BUFFER_TOO_LARGE" }),
    );
  });

  it("末尾が欠けた圧縮ファイルは読まない", () => {
    const truncated = zstdCompressSync(text).subarray(0, -1);
    expect(() => decodeCodexTranscript("/codex/run.jsonl.zst", truncated)).toThrow();
  });

  it("圧縮データの後ろに余分なバイトがあれば、前半だけを読まずに失敗する", () => {
    const trailing = Buffer.concat([zstdCompressSync(text), Buffer.from("junk")]);
    expect(() => decodeCodexTranscript("/codex/run.jsonl.zst", trailing)).toThrow(
      expect.objectContaining({ code: "ERR_TRAILING_JUNK_AFTER_STREAM_END" }),
    );
  });

  it("壊れた圧縮ファイルは読まない", () => {
    expect(() => decodeCodexTranscript("/codex/run.jsonl.zst", Buffer.from(text))).toThrow();
  });
});

describe("countCodexEvents", () => {
  it("同じセッションの窓内から定量値だけを読み出す", () => {
    const transcript = [
      header,
      line("event_msg", { type: "user_message", message: "手元だけの発話" }),
      line("response_item", { type: "message", role: "user" }),
      line("event_msg", { type: "turn_aborted" }),
      line("response_item", { type: "function_call", name: "exec" }),
      line("response_item", { type: "custom_tool_call", name: "apply_patch" }),
      line("response_item", { type: "function_call_output", output: [{ text: "Script failed" }] }),
      line("response_item", { type: "custom_tool_call_output", output: "Script completed" }),
      line("response_item", { type: "function_call_output", is_error: true }),
      line("response_item", { type: "function_call_output", output: [] }),
      line("response_item", { type: "function_call_output", output: "判定できない出力" }),
      line("response_item", { type: "function_call_output" }),
      line("event_msg", { type: "user_message" }, "1970-01-01T00:02:00.000Z"),
      line("event_msg", { type: "user_message" }, "1970-01-01T00:00:59.999Z"),
      line("event_msg", { type: "user_message" }, "invalid"),
      "{",
      "42",
      JSON.stringify({ type: "event_msg" }),
      JSON.stringify({ type: "event_msg", payload: { type: "user_message" } }),
    ].join("\n");

    expect(countCodexEvents(transcript, window)).toEqual({
      humanPrompts: 1,
      toolCalls: 2,
      toolFailures: 2,
      interrupts: 1,
    });
  });

  it("別の作業ツリーへ移動した区間を集計から外す", () => {
    const transcript = [
      header,
      line("turn_context", { cwd: "/repo-other" }),
      line("event_msg", { type: "user_message" }),
      line("turn_context", { cwd: "/repo/src" }),
      line("event_msg", { type: "user_message" }),
    ].join("\n");

    expect(countCodexEvents(transcript, window)?.humanPrompts).toBe(1);
  });

  it("成否が見えない場合は失敗を未計測のままにする", () => {
    const transcript = [
      header,
      line("response_item", { type: "function_call", name: "exec" }),
      line("response_item", { type: "function_call_output", output: "通常出力" }),
    ].join("\n");

    expect(countCodexEvents(transcript, window)).toEqual({
      humanPrompts: 0,
      toolCalls: 1,
      interrupts: 0,
      toolFailures: undefined,
    });
  });

  it("窓内に発話や中断以外のイベントしかなければ集計しない", () => {
    const transcript = [header, line("event_msg", { type: "agent_message" })].join("\n");

    expect(countCodexEvents(transcript, window)).toBeUndefined();
  });

  it("記録の起点かセッションが一致しないときは集計しない", () => {
    const prompt = line("event_msg", { type: "user_message" });

    expect(countCodexEvents("", window)).toBeUndefined();
    expect(countCodexEvents(prompt, window)).toBeUndefined();
    expect(
      countCodexEvents([header, prompt].join("\n"), { ...window, id: "session-b" }),
    ).toBeUndefined();
    expect(
      countCodexEvents([header, prompt].join("\n"), {
        ...window,
        ownsDirectory: () => false,
      }),
    ).toBeUndefined();
    expect(
      countCodexEvents(
        [JSON.stringify({ type: "session_meta", payload: { id: window.id } }), prompt].join("\n"),
        window,
      ),
    ).toBeUndefined();
    expect(countCodexEvents(`${header}\n`, window)).toBeUndefined();
  });
});
