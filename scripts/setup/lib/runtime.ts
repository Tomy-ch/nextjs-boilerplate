import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR: string = path.resolve(__dirname, "../../..");

export type CommonOptions = {
  dryRun: boolean;
  help: boolean;
  rest: string[];
};

/**
 * 全ての setup スクリプトが共通で受ける旗（`--dry-run` / `--help`）を読み分ける。
 *
 * @param argv - コマンドライン引数（`process.argv` の 3 番目以降）
 * @returns 読み分けた旗と、旗として解釈しなかった残りの引数（`rest`）
 */
export function parseCommonFlags(argv: string[]): CommonOptions {
  const options: CommonOptions = {
    dryRun: false,
    help: false,
    rest: [],
  };

  for (const arg of argv) {
    if (arg === "--dry-run") {
      options.dryRun = true;
      continue;
    }

    if (arg === "--help" || arg === "-h") {
      options.help = true;
      continue;
    }

    options.rest.push(arg);
  }

  return options;
}

/**
 * エラーと使い方を標準エラーへ出し、終了コード 1 でプロセスを終える。戻らない。
 *
 * @param error - 利用者へ見せるエラー
 * @param printUsage - 使い方を出力する関数
 */
export function exitWithUsage(error: Error, printUsage: () => void): never {
  console.error(`エラー: ${error.message}`);
  console.error("");
  printUsage();
  process.exit(1);
}
