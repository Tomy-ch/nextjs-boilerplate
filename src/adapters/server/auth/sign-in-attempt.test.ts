import { beforeEach, describe, expect, it, vi } from "vitest";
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

function replaceRunning(id: string) {
  const attempt = beginBrowserAttempt(id, "running");
  if (attempt === null) throw new Error("テスト用の試行を置き換えられませんでした");
  return attempt;
}

beforeEach(() => {
  const attempts: unknown = Reflect.get(globalThis, Symbol.for("njbp.local-sign-in.attempts"));
  if (!(attempts instanceof Map)) throw new Error("試行の保管先が見つかりませんでした");
  attempts.clear();
});

describe("createBrowserAttempt", () => {
  // ----- 正常系 -----
  it("千件を上限に発行し、期限切れの参照を回収して再び発行できる", () => {
    vi.useFakeTimers();
    try {
      const ids = Array.from({ length: 1000 }, browser);
      expect(new Set(ids).size).toBe(1000);
      expect(createBrowserAttempt()).toBeNull();
      vi.advanceTimersByTime(600_000);
      expect(readBrowserAttempt(browser())?.stage).toBe("idle");
      expect(readBrowserAttempt(ids[0])).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("readBrowserAttempt", () => {
  // ----- 正常系 -----
  it("追加入力の画面に継続値を渡さない", () => {
    const id = browser();
    const binding = start(id);
    setChallenge(binding, "next", Date.now() + 10_000, "/settings");
    expect(readBrowserAttempt(id)).toStrictEqual({
      stage: "totp",
      formKey: expect.any(String),
      returnUrl: "/settings",
      retryAt: undefined,
      generation: binding.generation,
    });
  });

  // ----- 異常系 -----
  it("参照がない場合は null を返す", () => {
    expect(readBrowserAttempt(undefined)).toBeNull();
  });
});

describe("currentSessionBinding", () => {
  // ----- 正常系 -----
  it("世代と段階の両方が一致するときだけ受理する", () => {
    const id = browser();
    const binding = start(id);
    expect(currentSessionBinding(binding, "running")).toBe(true);
    expect(currentSessionBinding(binding, "active")).toBe(false);
    resetBrowserAttempt(id);
    start(id);
    expect(currentSessionBinding(binding, "running")).toBe(false);
  });
});

describe("beginBrowserAttempt", () => {
  // ----- 正常系 -----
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

  // ----- 異常系 -----
  it("古いフォームから別のブラウザの試行を開始できない", () => {
    const first = browser();
    const second = browser();
    const key = readBrowserAttempt(first)?.formKey;
    if (key === undefined) throw new Error("フォームを組み立てられませんでした");
    expect(beginBrowserAttempt(second, "running", key)).toBeNull();
    expect(beginBrowserAttempt(first, "running", key)).not.toBeNull();
    expect(beginBrowserAttempt(first, "running", key)).toBeNull();
  });

  it("今のフォームからでも、入力前の段階でなければ始めない", () => {
    const id = browser();
    const binding = start(id);
    const key = readBrowserAttempt(id)?.formKey;
    if (key === undefined) throw new Error("フォームを組み立てられませんでした");
    expect(beginBrowserAttempt(id, "running", key)).toBeNull();
    expect(currentSessionBinding(binding, "running")).toBe(true);
  });

  it("通常の試行の寿命を超える待機でも、期限まで参照を保って始めさせない", () => {
    vi.useFakeTimers();
    try {
      const id = browser();
      const retryAt = Date.now() + 1_200_000;
      resetBrowserAttempt(id, undefined, retryAt);
      vi.advanceTimersByTime(1_199_999);
      expect(readBrowserAttempt(id)).toMatchObject({ stage: "idle", retryAt });
      expect(beginBrowserAttempt(id, "running")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(["pending", "active"] as const)("%s のセッションが続く間は世代を変更しない", (stage) => {
    const id = browser();
    const binding = start(id);
    advanceSessionBinding(binding, "running", stage);
    expect(beginBrowserAttempt(id, "federation")).toBeNull();
    expect(currentSessionBinding(binding, stage)).toBe(true);
  });

  it("参照が失効した場合は開始しない", () => {
    expect(beginBrowserAttempt("unknown", "running")).toBeNull();
  });
});
describe("takeChallenge", () => {
  // ----- 正常系 -----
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
});
describe("setChallenge", () => {
  // ----- 正常系 -----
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

  // ----- 異常系 -----
  it("期限が過ぎた継続値や別の段階への応答を保管しない", () => {
    const id = browser();
    const binding = start(id);
    expect(setChallenge(binding, "old", Date.now())).toBe(false);
    expect(setChallenge(binding, "invalid", Number.NaN)).toBe(false);
    expect(currentSessionBinding(binding, "running")).toBe(true);
    resetBrowserAttempt(id);
    expect(setChallenge(binding, "previous", Date.now() + 10_000)).toBe(false);
    const next = start(id);
    advanceSessionBinding(next, "running", "pending");
    expect(setChallenge(next, "unexpected", Date.now() + 10_000)).toBe(false);
    expect(readBrowserAttempt(id)?.stage).toBe("pending");
  });

  it("試行の期限が過ぎてから届いた継続値を、例外にせず拒む", () => {
    vi.useFakeTimers();
    try {
      const binding = start(browser());
      vi.advanceTimersByTime(600_000);
      expect(setChallenge(binding, "late", Date.now() + 10_000)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("段階が同じでも、前の世代の継続値を保管しない", () => {
    const id = browser();
    const previous = replaceRunning(id);
    const current = replaceRunning(id);
    expect(setChallenge(previous, "previous", Date.now() + 10_000)).toBe(false);
    expect(currentSessionBinding(current, "running")).toBe(true);
  });
});
describe("advanceSessionBinding", () => {
  // ----- 正常系 -----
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

  it("段階を進めると、世代を保ったままフォームの一時値を替える", () => {
    const id = browser();
    const binding = start(id);
    const key = readBrowserAttempt(id)?.formKey;
    advanceSessionBinding(binding, "running", "pending");
    const advanced = readBrowserAttempt(id);
    expect(advanced?.generation).toBe(binding.generation);
    expect(advanced?.formKey).toEqual(expect.any(String));
    expect(advanced?.formKey).not.toBe(key);
  });

  // ----- 異常系 -----
  it("試行の期限が過ぎてから届いた応答を、例外にせず拒む", () => {
    vi.useFakeTimers();
    try {
      const binding = start(browser());
      vi.advanceTimersByTime(600_000);
      expect(advanceSessionBinding(binding, "running", "active")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("段階が同じでも、前の世代からは進めない", () => {
    const id = browser();
    const previous = replaceRunning(id);
    const current = replaceRunning(id);
    expect(advanceSessionBinding(previous, "running", "active")).toBe(false);
    expect(currentSessionBinding(current, "running")).toBe(true);
  });

  it("失効済みの資格情報では遷移せず、有効な場合は資格情報の期限まで認可する", () => {
    vi.useFakeTimers();
    try {
      const binding = start(browser());
      expect(advanceSessionBinding(binding, "running", "active", Date.now())).toBe(false);
      expect(advanceSessionBinding(binding, "running", "active", Date.now() + 1000)).toBe(true);
      vi.advanceTimersByTime(999);
      expect(currentSessionBinding(binding, "active")).toBe(true);
      vi.advanceTimersByTime(1);
      expect(currentSessionBinding(binding, "active")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
describe("resetBrowserAttempt", () => {
  // ----- 正常系 -----
  it("世代を指定しない破棄でも次に試行できる時刻は保持する", () => {
    const id = browser();
    const retryAt = Date.now() + 1000;
    resetBrowserAttempt(id, undefined, retryAt);
    expect(resetBrowserAttempt(id)).toBe(true);
    expect(readBrowserAttempt(id)).toMatchObject({ stage: "idle", retryAt });
    expect(resetBrowserAttempt("unknown")).toBe(false);
  });

  // ----- 異常系 -----
  it("遅れて返った前の試行の成功や破棄が、現在の試行に影響しない", () => {
    const id = browser();
    const first = start(id);
    const second = beginBrowserAttempt(id, "federation");
    expect(second).not.toBeNull();
    expect(advanceSessionBinding(first, "running", "active")).toBe(false);
    expect(resetBrowserAttempt(id, first.generation)).toBe(false);
    expect(readBrowserAttempt(id)?.generation).toBe(second?.generation);
  });
});
