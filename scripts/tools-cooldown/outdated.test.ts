import { describe, expect, it, vi } from "vitest";
import { inspectPin, outdatedReport } from "./outdated";
import type { FetchJson } from "./published";

const now = new Date("2026-02-15T00:00:00Z");
const windows = { "github-release": 14, registry: 7 };
const pin = { key: "aqua:owner/tool", version: "1.8.0" };
const at = new Date("2026-02-01T00:00:00Z");
const latest = { version: "1.11.0", at: now };
const eligible = { version: "1.10.0", at };
const releases =
  (versions: Record<string, string>): FetchJson =>
  async () => ({
    status: 200,
    body: Object.entries(versions).map(([tag_name, published_at]) => ({
      tag_name,
      published_at,
      draft: false,
      prerelease: false,
    })),
  });

describe("inspectPin", () => {
  it("公開順によらず数値順で最新版と満14日を経た最新版を別々に選ぶ", async () => {
    const fetchJson = releases({
      "v1.9.0": at.toISOString(),
      "1.11.0": now.toISOString(),
      "v1.10.0": at.toISOString(),
      "1.8.0": "2025-12-01",
    });
    await expect(inspectPin(pin, windows, now, fetchJson)).resolves.toEqual({
      kind: "update",
      latest,
      eligible,
      days: 14,
    });
  });
  it("14 日に 1 ミリ秒足りず、古い版だけが期間を満たすときは窓待ちだけになる", async () => {
    const fetchJson = releases({ "1.7.0": "2025-12-01", "1.10.0": at.toISOString() });
    await expect(inspectPin(pin, windows, new Date(now.getTime() - 1), fetchJson)).resolves.toEqual(
      { kind: "update", latest: eligible, eligible: null, days: 14 },
    );
  });
  it("レジストリは 7 日で更新できる", async () => {
    const fetchJson = async () => ({
      status: 200,
      body: { versions: { "1.9.0": {} }, time: { "1.9.0": "2026-02-08" } },
    });
    const release = { version: "1.9.0", at: new Date("2026-02-08") };
    await expect(inspectPin({ ...pin, key: "npm:tool" }, windows, now, fetchJson)).resolves.toEqual(
      { kind: "update", days: 7, latest: release, eligible: release },
    );
  });
  it("固定版の v を除いて同じなら既に最新", async () => {
    await expect(
      inspectPin({ ...pin, version: "v1.8.0" }, windows, now, releases({ "1.8.0": "2026-01-01" })),
    ).resolves.toEqual({ kind: "current" });
  });
  it("対象外は問い合わせず、不明な経路や読めない固定版と分ける", async () => {
    const fetchJson = vi.fn<FetchJson>();
    await expect(
      inspectPin({ ...pin, key: "core:node" }, windows, now, fetchJson),
    ).resolves.toEqual({ kind: "excluded" });
    await expect(
      inspectPin({ ...pin, key: "cargo:tool" }, windows, now, fetchJson),
    ).resolves.toEqual({ kind: "unresolved", reason: "未対応の backend です" });
    await expect(
      inspectPin({ ...pin, version: "latest" }, windows, now, fetchJson),
    ).resolves.toMatchObject({ kind: "unresolved", reason: expect.stringContaining("X.Y.Z") });
    expect(fetchJson).not.toHaveBeenCalled();
  });
  it("上流に安定版が無いときは最新と断定しない", async () => {
    await expect(inspectPin(pin, windows, now, releases({}))).resolves.toEqual({
      kind: "unresolved",
      reason: "安定版が見つかりません",
    });
  });
  it("固定版より古い版を提案しない", async () => {
    await expect(
      inspectPin(pin, windows, now, releases({ "1.0.0": "2026-01-01" })),
    ).resolves.toMatchObject({
      kind: "unresolved",
      reason: expect.stringContaining("1.0.0 が固定版より古い"),
    });
  });
  it("上流の取得に失敗した pin に理由を残す", async () => {
    await expect(
      inspectPin(pin, windows, now, async () => {
        throw new Error("offline");
      }),
    ).resolves.toEqual({ kind: "unresolved", reason: "offline" });
  });
});

describe("outdatedReport", () => {
  it("同じ pin の候補と窓待ちを併記し、他の pin が未確認でも候補を通知する", () => {
    const report = outdatedReport(
      [
        { pin, result: { kind: "update", latest, eligible, days: 14 } },
        {
          pin: { ...pin, key: "npm:@org/tool" },
          result: { kind: "unresolved", reason: "失敗\n## @foo `bar`" },
        },
      ],
      windows,
      now,
    );
    expect(report.state).toBe("open");
    expect(report.unresolved).toBe(1);
    expect(report.body).toContain(
      "今すぐ上げられる (1 件)\n\n- `aqua:owner/tool@1.8.0` → `1.10.0` (公開 2026-02-01)",
    );
    expect(report.body).toContain(
      "窓待ち (1 件)\n\n- `aqua:owner/tool@1.8.0` → `1.11.0` (公開 2026-02-15、2026-03-01 に期間満了)",
    );
    expect(report.body).toContain("`npm:@org/tool@1.8.0` `` 失敗 ## @foo `bar` ``");
  });
  it("最新版が更新候補なら窓待ちには載せない", () => {
    const report = outdatedReport(
      [{ pin, result: { kind: "update", latest: eligible, eligible, days: 14 } }],
      windows,
      now,
    );
    expect(report.body).toContain("窓待ち (0 件)");
    expect(report.state).toBe("open");
  });
  it("窓待ち、既に最新、対象外だけなら閉じる", () => {
    const report = outdatedReport(
      [
        { pin, result: { kind: "update", latest, eligible: null, days: 14 } },
        { pin: { ...pin, key: "npm:pkg" }, result: { kind: "current" } },
        { pin: { ...pin, key: "core:node" }, result: { kind: "excluded" } },
      ],
      windows,
      now,
    );
    expect(report.state).toBe("closed");
    expect(report.unresolved).toBe(0);
    expect(report.body).toContain("今すぐ上げられる (0 件)");
    expect(report.body).toContain("窓待ち (1 件)");
    expect(report.body).toContain("既に最新 (1 件)\n\n- `npm:pkg@1.8.0`");
    expect(report.body).toContain("対象外 (言語ランタイム) (1 件)\n\n- `core:node@1.8.0`");
  });
  it("候補がなくても未確認があれば状態を変えない", () => {
    expect(
      outdatedReport([{ pin, result: { kind: "unresolved", reason: "HTTP 403" } }], windows, now),
    ).toMatchObject({ state: "keep", unresolved: 1 });
  });
  it("入力が空なら閉じる判定を出さない", () => {
    expect(() => outdatedReport([], windows, now)).toThrow("調査する pin がありません");
  });
});
