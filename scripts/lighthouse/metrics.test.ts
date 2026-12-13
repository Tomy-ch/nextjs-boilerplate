import { describe, expect, it, vi } from "vitest";

import { aggregate, measureWithRetry, median, readMetrics } from "./metrics";

/** LHR の、判定に要る部分だけを組み立てる。 */
function lhr(values: { lcp?: number; cls?: number; tbt?: number } = {}): Record<string, unknown> {
  return {
    requestedUrl: "http://127.0.0.1:3300/",
    audits: {
      "largest-contentful-paint": { numericValue: values.lcp ?? 1200 },
      "cumulative-layout-shift": { numericValue: values.cls ?? 0.02 },
      "total-blocking-time": { numericValue: values.tbt ?? 40 },
    },
  };
}

describe("readMetrics", () => {
  // ----- 正常系 -----
  it("LCP / CLS / TBT を取り出す", () => {
    expect(readMetrics(lhr({ lcp: 2100, cls: 0.05, tbt: 120 }))).toEqual({
      lcpMs: 2100,
      clsScore: 0.05,
      tbtMs: 120,
    });
  });

  it("0 の指標もそのまま読む", () => {
    expect(readMetrics(lhr({ cls: 0 })).clsScore).toBe(0);
  });

  // ----- 異常系 -----
  it("計測そのものが失敗していれば、符牒と説明の両方を添えて落ちる", () => {
    expect(() =>
      readMetrics({
        ...lhr(),
        runtimeError: { code: "NO_FCP", message: "描画されませんでした" },
      }),
    ).toThrow("NO_FCP 描画されませんでした");
  });

  it("指標が欠けていれば、どの audit が無いかを言って落ちる", () => {
    expect(() => readMetrics({ requestedUrl: "http://127.0.0.1:3300/", audits: {} })).toThrow(
      "largest-contentful-paint",
    );
  });

  it("指標が数値でなければ、その audit を指して落ちる", () => {
    expect(() =>
      readMetrics({
        requestedUrl: "http://127.0.0.1:3300/",
        audits: { "largest-contentful-paint": { numericValue: null } },
      }),
    ).toThrow("largest-contentful-paint");
  });

  it("指標が負であれば、その audit を指して落ちる", () => {
    expect(() => readMetrics(lhr({ lcp: -1 }))).toThrow("largest-contentful-paint");
  });

  it("LHR の形そのものが違えば落ちる", () => {
    expect(() => readMetrics({})).toThrow();
  });
});

describe("measureWithRetry", () => {
  const traceError = {
    ...lhr(),
    runtimeError: { code: "NO_NAVSTART", message: "起点がありません" },
  };
  const otherError = { ...lhr(), runtimeError: { code: "NO_FCP", message: "NO_NAVSTART" } };

  it("初回が成功したらその値を返し、再試行しない", async () => {
    const attempt = vi.fn(async () => readMetrics(lhr()));
    const onRetry = vi.fn();

    await expect(measureWithRetry(attempt, onRetry)).resolves.toEqual(readMetrics(lhr()));
    expect(attempt).toHaveBeenCalledTimes(1);
    expect(onRetry).not.toHaveBeenCalled();
  });

  it("トレース以外の失敗も一度は再試行する", async () => {
    const attempt = vi
      .fn(async () => readMetrics(lhr()))
      .mockRejectedValueOnce(new Error("起動失敗"));
    const onRetry = vi.fn();

    await expect(measureWithRetry(attempt, onRetry)).resolves.toEqual(readMetrics(lhr()));
    expect(attempt).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenCalledExactlyOnceWith(new Error("起動失敗"));
  });

  it("NO_NAVSTART が二度続いたときだけ三度目を測り、成功した指標だけを返す", async () => {
    const success = lhr({ lcp: 2345 });
    const reports = [traceError, traceError, success];
    const attempt = vi.fn(async () => readMetrics(reports.shift()));
    const onRetry = vi.fn();

    await expect(measureWithRetry(attempt, onRetry)).resolves.toEqual(readMetrics(success));
    expect(attempt).toHaveBeenCalledTimes(3);
    expect(onRetry).toHaveBeenCalledTimes(2);
  });

  it("NO_NAVSTART が二度続いた後に別の原因で失敗したら三度目の例外をそのまま返す", async () => {
    const lastFailure = new Error("ブラウザが終了しました");
    const attempt = vi
      .fn(async () => readMetrics(traceError))
      .mockImplementationOnce(async () => readMetrics(traceError))
      .mockImplementationOnce(async () => readMetrics(traceError))
      .mockRejectedValueOnce(lastFailure);
    const onRetry = vi.fn();

    await expect(measureWithRetry(attempt, onRetry)).rejects.toBe(lastFailure);
    expect(attempt).toHaveBeenCalledTimes(3);
    expect(onRetry).toHaveBeenCalledTimes(2);
  });

  it("三度とも起点を失ったら失敗を隠さず符牒と説明を残す", async () => {
    const attempt = vi.fn(async () => readMetrics(traceError));
    const onRetry = vi.fn();

    await expect(measureWithRetry(attempt, onRetry)).rejects.toThrow(
      "NO_NAVSTART 起点がありません",
    );
    expect(attempt).toHaveBeenCalledTimes(3);
    expect(onRetry).toHaveBeenCalledTimes(2);
  });

  it.each([
    { name: "初回の符牒が違う", reports: [otherError, traceError], reason: "NO_NAVSTART 起点" },
    { name: "再試行の符牒が違う", reports: [traceError, otherError], reason: "NO_FCP NO_NAVSTART" },
    { name: "両方とも別の失敗", reports: [otherError, otherError], reason: "NO_FCP NO_NAVSTART" },
    { name: "初回の結果が無い", reports: [undefined, traceError], reason: "NO_NAVSTART 起点" },
    { name: "再試行の結果が壊れた", reports: [traceError, {}], reason: "requestedUrl" },
  ])("$name ときは二度目の失敗で打ち切る", async ({ reports, reason }) => {
    const attempt = vi.fn(async () => readMetrics(reports.shift()));
    const onRetry = vi.fn();

    await expect(measureWithRetry(attempt, onRetry)).rejects.toThrow(reason);
    expect(attempt).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("median", () => {
  // ----- 正常系 -----
  it("奇数個なら真ん中を返す", () => {
    expect(median([300, 100, 200])).toBe(200);
  });

  it("偶数個なら小さい側を返す", () => {
    expect(median([100, 200, 300, 400])).toBe(200);
  });

  it("1 つだけならそれを返す", () => {
    expect(median([42])).toBe(42);
  });

  it("極端に遅い 1 回に引きずられない", () => {
    expect(median([100, 110, 9000])).toBe(110);
  });

  // ----- 異常系 -----
  it("試行が 1 つも無ければ落ちる", () => {
    expect(() => median([])).toThrow("試行が 1 つもありません");
  });
});

describe("aggregate", () => {
  // ----- 正常系 -----
  it("指標ごとに独立して中央値を採る", () => {
    expect(
      aggregate([
        { lcpMs: 3000, clsScore: 0.01, tbtMs: 50 },
        { lcpMs: 1000, clsScore: 0.3, tbtMs: 200 },
        { lcpMs: 2000, clsScore: 0.02, tbtMs: 10 },
      ]),
    ).toEqual({ lcpMs: 2000, clsScore: 0.02, tbtMs: 50 });
  });

  // ----- 異常系 -----
  it("試行が 1 つも無ければ、中央値を採る側の理由で落ちる", () => {
    expect(() => aggregate([])).toThrow("試行が 1 つもありません");
  });
});
