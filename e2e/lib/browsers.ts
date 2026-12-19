// cross browser で回す描画エンジンの宣言。撮る側（`playwright.e2e.config.ts` の projects）と、
// 何を見ていて何を見ていないかを書く側（`.github/workflows/e2e.yaml` / [README](../README.md)）が
// 読む唯一の宣言。

/**
 * ジャーニーを回す描画エンジン。
 *
 * @remarks
 * 見ているのは 3 エンジンだけで、ブラウザの銘柄も版も見ていません。版は Playwright の
 * コンテナイメージ（`docker-compose.dev-tools.yml` の digest）が決めます。絞った事実を宣言に
 * 残すのは、job 名の "Cross Browser" が「全部見ている」と読まれるためです
 * （[README](../README.md#bands-and-engines-come-from-declarations)）。
 */
export const ENGINES = ["chromium", "firefox", "webkit"] as const;

/** 回す描画エンジン。Playwright の project 名でもある。 */
export type Engine = (typeof ENGINES)[number];

/**
 * 画面の基準画像を撮るエンジン。
 *
 * @remarks
 * 1 つに絞るのは、**同じ画面をエンジンを変えて撮ると必ず差分になる**ためです。3 つぶんの
 * 基準画像は「3 通りの正しい絵」を持つことになり、退行と描画差の区別が付きません。
 *
 * 他の 2 つで見るのは**見た目ではなく成立**です。ジャーニーが通ること、ブラウザが異常を
 * 報告しないことは 3 つとも見ます。
 */
export const SHOT_ENGINE: Engine = "chromium";

/** Playwright が既定で持つデスクトップのデバイス名。 */
export type DesktopDevice = "Desktop Chrome" | "Desktop Firefox" | "Desktop Safari";

/**
 * 描画エンジンに、Playwright が既定で持つデバイス名を対応させる。
 *
 * @remarks
 * 設定ファイルではなくここに置くのは、**取り違えても実行が緑のまま**だからです。project の名前は
 * エンジン名でも、渡すデバイスがそのエンジンでなければ、別のエンジンで回した結果が
 * `firefox` の名前で報告されます。cross browser で見たいものがそこで消えます。
 *
 * @param engine - 回す描画エンジン
 * @returns engine に対応する Playwright のデバイス名
 */
export function deviceFor(engine: Engine): DesktopDevice {
  if (engine === "firefox") return "Desktop Firefox";
  if (engine === "webkit") return "Desktop Safari";

  return "Desktop Chrome";
}
