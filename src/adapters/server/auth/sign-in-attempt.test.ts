import { describe, expect, it, vi } from "vitest";
import {
  advanceSessionBinding,
  beginBrowserAttempt,
  createBrowserAttempt,
  currentSessionBinding,
  readBrowserAttempt,
  resetBrowserAttempt,
  setChallenge,
  takeChallenge,
} from "./sign-in-attempt";

function browser() {
  const id = createBrowserAttempt();
  if (id === null) throw new Error("テスト用の参照を作れませんでした");
  return id;
}

function start(id: string) {
  const attempt = beginBrowserAttempt(id, "running", readBrowserAttempt(id)?.formKey);
  if (attempt === null) throw new Error("テスト用の試行を開始できませんでした");
  return attempt;
}

describe("sign-in-attempt", () => {
  it("古いフォームから別のブラウザの試行を開始できない", () => {
    const first = browser();
    const second = browser();
    const key = readBrowserAttempt(first)?.formKey;
    if (key === undefined) throw new Error("フォームを組み立てられませんでした");
    expect(beginBrowserAttempt(second, "running", key)).toBeNull();
    expect(beginBrowserAttempt(first, "running", key)).not.toBeNull();
    expect(beginBrowserAttempt(first, "running", key)).toBeNull();
  });

  it("最新の継続値を一度だけ消費し、次の入力は新しいフォームに割り当てる", () => {
    const id = browser();
    const binding = start(id);
    expect(setChallenge(binding, "first", Date.now() + 10_000, "/mypage")).toBe(true);
    const firstKey = readBrowserAttempt(id)?.formKey ?? "";
    expect(takeChallenge(id, firstKey)).toEqual({
      binding,
      continuation: "first",
      returnUrl: "/mypage",
    });
    expect(takeChallenge(id, firstKey)).toBeNull();
    expect(setChallenge(binding, "second", Date.now() + 10_000, "/mypage")).toBe(true);
    expect(takeChallenge(id, firstKey)).toBeNull();
    expect(takeChallenge(id, readBrowserAttempt(id)?.formKey ?? "")?.continuation).toBe("second");
  });

  it.each([
    { name: "上流で短く指定された期限", first: 10_000, next: 15_000, expires: 15_000 },
    { name: "最初の入力からの三分の上限", first: 240_000, next: 240_000, expires: 180_000 },
  ])("$name で失効し、追加入力の再要求で上限を延長しない", ({ first, next, expires }) => {
    vi.useFakeTimers();
    try {
      const origin = Date.now();
      const id = browser();
      const binding = start(id);

      expect(setChallenge(binding, "first", origin + first, "/mypage")).toBe(true);
      vi.advanceTimersByTime(5_000);
      expect(takeChallenge(id, readBrowserAttempt(id)?.formKey ?? "")?.continuation).toBe("first");
      expect(setChallenge(binding, "second", origin + next, "/mypage")).toBe(true);
      const key = readBrowserAttempt(id)?.formKey ?? "";

      vi.advanceTimersByTime(expires - 5_001);
      expect(readBrowserAttempt(id)).toMatchObject({ stage: "totp", formKey: key });
      vi.advanceTimersByTime(1);
      expect(takeChallenge(id, key)).toBeNull();
      expect(readBrowserAttempt(id)?.stage).toBe("idle");
    } finally {
      vi.useRealTimers();
    }
  });

  it("登録用から通常への昇格を一度に制限し、ログアウト後に旧世代を拒否する", () => {
    const id = browser();
    const binding = start(id);
    expect(advanceSessionBinding(binding, "running", "pending")).toBe(true);
    expect(advanceSessionBinding(binding, "pending", "active")).toBe(true);
    expect(advanceSessionBinding(binding, "pending", "active")).toBe(false);
    expect(currentSessionBinding(binding, "pending")).toBe(false);
    expect(resetBrowserAttempt(id, binding.generation)).toBe(true);
    expect(currentSessionBinding(binding, "active")).toBe(false);
    expect(advanceSessionBinding(binding, "running", "active")).toBe(false);
  });

  it("遅れて返った前の試行の成功や破棄が、現在の試行に影響しない", () => {
    const id = browser();
    const first = start(id);
    const second = beginBrowserAttempt(id, "federation");
    expect(second).not.toBeNull();
    expect(advanceSessionBinding(first, "running", "active")).toBe(false);
    expect(resetBrowserAttempt(id, first.generation)).toBe(false);
    expect(readBrowserAttempt(id)?.generation).toBe(second?.generation);
  });

  it("待機中は新しい試行を始めず、期限後に別の識別子で再開する", () => {
    vi.useFakeTimers();
    try {
      const id = browser();
      const first = start(id);
      expect(resetBrowserAttempt(id, first.generation, Date.now() + 1_000)).toBe(true);
      expect(beginBrowserAttempt(id, "running")).toBeNull();
      vi.advanceTimersByTime(1_000);
      expect(start(id).generation).not.toBe(first.generation);
    } finally {
      vi.useRealTimers();
    }
  });
});
