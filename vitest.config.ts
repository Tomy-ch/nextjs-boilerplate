import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

import { EXCLUDED_FROM_CHECKS } from "./scripts/lib/untested-modules";

/** 100% を要求する 4 指標。分割実行には掛けず、blob を合流させた側（`vitest run --mergeReports --coverage`）だけが判定する。 */
const COVERAGE_THRESHOLDS = {
  branches: 100,
  functions: 100,
  lines: 100,
  statements: 100,
} as const;

/** 分割の 1 台か。CI が `VITEST_SHARDED=1` で宣言する（`--shard` は設定から読めない）。未設定の手元と保護ブランチは閾値を持つ。 */
const isShard = process.env["VITEST_SHARDED"] === "1";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // `tsconfig.json` の `paths` の写し（vitest は読まない）。
      "~catalog": fileURLToPath(new URL("./.storybook", import.meta.url)),
      // App Router の build と揃える。素の `next/dynamic` は Suspense を通らず待機表示が食い違う。
      "next/dynamic": "next/dist/api/app-dynamic",
    },
  },
  test: {
    environment: "node",
    // src の外のテストも同じ gate に載せる（別 suite だと片方だけ緑を作れる）。
    // `scripts/` は lint とゲートの判定なので [vitest.scripts.config.ts](vitest.scripts.config.ts) の別 suite。
    include: [
      "{src,tokens,docs-viewer,mocks,eslint-rules,baseline,vrt,e2e}/**/*.test.{ts,tsx}",
      // カタログが自分で持つ判定。設定ファイルは判定を持てないので、外すものは
      // `scripts/lib/untested-modules.ts` の宣言が持つ。
      ".storybook/**/*.test.{ts,tsx}",
      // リポジトリ直下。相手はアプリの build 設定とこの suite 自身の harness で、lint やゲートではない。
      "*.test.{ts,tsx}",
    ],
    setupFiles: ["./vitest.setup.ts"],
    // client config は build 時置換を前提に静的に読む。この実行は置換しないため供給する。
    env: {
      NEXT_PUBLIC_HTTP_MAX_URL_BYTES: "8000",
      NEXT_PUBLIC_HTTP_MAX_UPLOAD_BYTES: "4194304",
      // UTC 以外へ固定する。UTC だと符号の取り違えが「たまたま正しい」結果になり検出できない。
      TZ: "Asia/Tokyo",
    },
    coverage: {
      provider: "istanbul",
      // 実行対象と計測対象を揃える。片方だけ広げるとゲートに載らない範囲ができる。
      include: [
        "src/**/*.{ts,tsx}",
        "docs-viewer/src/**/*.{ts,tsx}",
        "tokens/**/*.ts",
        "eslint-rules/**/*.ts",
        "baseline/lib/**/*.ts",
        "vrt/**/*.ts",
        "e2e/**/*.ts",
        ".storybook/**/*.{ts,tsx}",
        // 直下。照合は絶対パスへの部分一致なので、根元から綴らないと全階層に当たる。
        // `setupFiles` の `vitest.setup.ts` は vitest が固定で外すため数えられない。
        `${fileURLToPath(new URL(".", import.meta.url))}*.{ts,tsx}`,
      ],
      // 除外は `scripts/lib/untested-modules.ts` が持つ。ここへ足すとゲート側とずれる。
      exclude: [
        "src/**/*.test.{ts,tsx}",
        "src/**/*.stories.{ts,tsx}",
        "docs-viewer/src/**/*.test.{ts,tsx}",
        "docs-viewer/src/**/*.stories.{ts,tsx}",
        "eslint-rules/**/*.test.ts",
        "baseline/lib/**/*.test.ts",
        "vrt/**/*.test.ts",
        "e2e/**/*.test.ts",
        ".storybook/**/*.test.{ts,tsx}",
        ".storybook/**/*.stories.{ts,tsx}",
        ...EXCLUDED_FROM_CHECKS,
      ],
      // `lcov` は `.octocov.yaml` が読む。`text` は閾値割れが埋もれないよう 100% を伏せる。
      reporter: isShard ? ["json"] : [["text", { skipFull: true }], "lcov"],
      thresholds: isShard ? undefined : COVERAGE_THRESHOLDS,
    },
  },
});
