import { describe, expect, it } from "vitest";

import {
  LIVE_BRANCH_PATTERNS,
  PRUNE_THRESHOLDS,
  RETAINED_TAG_COUNT,
  SNAPSHOT_REF_PREFIX,
} from "./retention";

describe("LIVE_BRANCH_PATTERNS", () => {
  // ----- 正常系 -----
  it("production・staging・develop を保持する", () => {
    expect(LIVE_BRANCH_PATTERNS).toEqual(
      expect.arrayContaining(["production", "staging", "develop"]),
    );
  });

  // ----- 異常系 -----
  it("撮影の ref 側と接頭辞が衝突しない", () => {
    const conflicting = LIVE_BRANCH_PATTERNS.filter((pattern) =>
      pattern.startsWith(SNAPSHOT_REF_PREFIX),
    );

    expect(conflicting).toEqual([]);
  });
});

describe("PRUNE_THRESHOLDS", () => {
  // ----- 正常系 -----
  it("リポジトリサイズが 1 GiB に達する前に通知する", () => {
    expect(PRUNE_THRESHOLDS.repositoryMiB).toBeLessThan(1024);
  });

  // ----- 異常系 -----
  it("0 で鳴らない（毎月鳴る報告は読まれない）", () => {
    expect(PRUNE_THRESHOLDS.removableRefs).toBeGreaterThan(0);
    expect(PRUNE_THRESHOLDS.repositoryMiB).toBeGreaterThan(0);
  });
});

describe("RETAINED_TAG_COUNT", () => {
  // ----- 正常系 -----
  it("直近のタグを 1 本以上残す", () => {
    expect(RETAINED_TAG_COUNT).toBeGreaterThan(0);
  });
});
