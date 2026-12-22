import { describe, expect, it } from "vitest";

import { countCodexEvents, isCodexTranscriptPath } from "./codex";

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
