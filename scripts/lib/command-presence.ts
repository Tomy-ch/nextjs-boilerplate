import { execFileSync } from "node:child_process";

/**
 * PATH 上にコマンドが居るかだけを見る。
 *
 * @remarks
 * `--version` が非ゼロで終わる状態（初回セットアップ待ちなど）を「居ない」とは扱いません。
 * `--version` を起動し、実行時のエラーコードが `ENOENT` のときだけ false を返します。居るのに
 * 「居ない」と答えると、導入済みの環境で毎回セットアップ手順を促すことになります。
 *
 * @param command - 確かめるコマンド名
 * @returns PATH 上に居れば true
 */
export function isCommandOnPath(command: string): boolean {
  try {
    execFileSync(command, ["--version"], { stdio: "ignore" });

    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== "ENOENT";
  }
}
