import type { KnipConfig } from "knip";

import { CONNECTION_PORTS } from "./architecture";
import { ENTRYPOINT_PATTERNS, GENERATED_MODULES } from "./scripts/lib/untested-modules";

/**
 * 未使用の file / export / dependency を検出する設定。
 *
 * @remarks
 * 公開面（`src/components/**` と [`architecture.ts`](architecture.ts) の `CONNECTION_PORTS`）は入口として
 * 宣言し、export の未使用を問いません。それ以外の層で呼ばれない export は死んだコードです。
 * 入口と生成物の宣言は [`scripts/lib/untested-modules.ts`](scripts/lib/untested-modules.ts) から読み直し、
 * 写しません。
 */

/** 公開面。内部から呼ばれないことが正常な層。 */
const PUBLISHED_SURFACE = ["src/components/**/*.{ts,tsx}"];

/**
 * import では現れない依存。各項目の末尾が撤去条件。
 *
 * - `date-fns` — 日付演算の採用ライブラリ。置いてあること自体が提供物。採用を取り下げたら外す
 * - `@commitlint/cli` — `make commitlint` が起動する（knip は Makefile を読まない）。起動元が TypeScript 側へ移ったら外す
 * - `lefthook` — git hook 経由。hook 未導入のチェックアウト（CI）でだけ未使用に見える。hook の導入がチェックアウト時に済むようになったら外す
 * - `lighthouse` — `scripts/lighthouse/` が子プロセスで起動する（理由は同 `index.ts`）。import へ戻せたら外す
 * - `chrome-devtools-mcp` — CLI を `pnpm exec` で起動する。観測の「掘る」レーンの道具を差し替えたら外す
 */
const NON_IMPORTED_DEPENDENCIES = [
  "date-fns",
  "@commitlint/cli",
  "lefthook",
  "lighthouse",
  "chrome-devtools-mcp",
];

/**
 * 依存として持たない実行ファイル。各項目の末尾が撤去条件。
 *
 * - `make` — `scripts/review/` が build のレシピを呼ぶ（手順を写さない）。build の起動元が TypeScript 側へ移ったら外す
 * - `codex` — `scripts/sync-ai/` が利用者環境の CLI を起動する（導入しない）。スキルの同期を Codex に委ねなくなったら外す
 */
const NON_DEPENDENCY_BINARIES = ["make", "codex"];

const config: KnipConfig = {
  // playwright.config.ts はコンテナ外で読み込むと落ちる。plugin は設定を読み込むため false にし、
  // spec と設定は entry から直接指す（ignore へ回すと設定だけが使う宣言が未使用に見える）。
  playwright: false,
  workspaces: {
    ".": {
      entry: [
        // 開発と CI の build にだけ含まれる route segment（`next.config.ts` の `pageExtensions`）。
        // Next の plugin は既定の拡張子しか入口と見なさないため、ここで名指しする。
        "src/app/**/page.dev.tsx",
        ...ENTRYPOINT_PATTERNS,
        ...PUBLISHED_SURFACE,
        ...CONNECTION_PORTS,
        "vrt/*.spec.ts",
        "playwright.config.ts",
        "e2e/**/*.spec.ts",
        "playwright.e2e.config.ts",
        "playwright.maintenance.config.ts",
        "playwright.metadata.config.ts",
      ],
      ignore: [...GENERATED_MODULES],
      ignoreDependencies: NON_IMPORTED_DEPENDENCIES,
      ignoreBinaries: NON_DEPENDENCY_BINARIES,
    },
    "docs-viewer": {
      // stylesheet が `@import "tailwindcss"` を辿るだけで、TypeScript には現れない。
      ignoreDependencies: ["tailwindcss"],
    },
  },
};

export default config;
