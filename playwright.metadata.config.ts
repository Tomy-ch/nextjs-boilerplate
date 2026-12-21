import { defineConfig, devices } from "@playwright/test";

import { deviceFor, SHOT_ENGINE } from "./e2e/lib/browsers";

// 索引を許可した専用ビルドで公開面を検査する。詳細は e2e/README.md を参照。
const BASE_URL = process.env["E2E_BASE_URL"] ?? "http://127.0.0.1:3000"; // DevSkim: ignore DS162092

export default defineConfig({
  testDir: "./e2e/metadata",
  testMatch: "**/*.spec.ts",
  outputDir: "tmp/e2e/metadata-results",
  fullyParallel: true,
  timeout: 60_000,
  retries: 0,
  // 失敗の報告は JSON を読む（scripts/test-report）。ログの末尾を切り出すと、
  // 何件のうち何件が落ちたかが本文から消える。
  reporter: [["list"], ["json", { outputFile: "tmp/e2e/metadata-report.json" }]],
  use: {
    baseURL: BASE_URL,
    timezoneId: "Asia/Tokyo",
    locale: "ja-JP",
    trace: "retain-on-failure",
  },
  projects: [{ name: SHOT_ENGINE, use: { ...devices[deviceFor(SHOT_ENGINE)] } }],
});
