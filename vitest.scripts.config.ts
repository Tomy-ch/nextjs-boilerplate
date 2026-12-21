import { defineConfig } from "vitest/config";

import { EXCLUDED_FROM_CHECKS } from "./scripts/lib/untested-modules";

/**
 * 補助スクリプト(`scripts/**&#47;*.ts`)の suite。
 *
 * アプリ本体のテストと分けて実行する理由は [scripts の README](./scripts/README.md) を参照。
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["scripts/**/*.test.ts"],
    coverage: {
      provider: "istanbul",
      // 並行するアプリ本体のテストが中間ファイルを削除しないよう、出力先を分ける。
      reportsDirectory: "coverage-scripts",
      // 母数はディレクトリの列挙ではなく全 `.ts` に取る。ツールのディレクトリを足したとき
      // 黙って母数から漏れるのを避ける。外すのは除外宣言だけ。
      include: ["scripts/**/*.ts"],
      // `src/` の被覆率は、スクリプトから import した場合もアプリ本体の設定で集計する。
      exclude: [...EXCLUDED_FROM_CHECKS, "src/**"],
      reporter: ["text"],
      thresholds: {
        branches: 100,
        functions: 100,
        lines: 100,
        statements: 100,
      },
    },
  },
});
