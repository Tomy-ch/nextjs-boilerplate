// サンプル破棄の検証の入口。判定は verify.ts が持ち、ここは入力の収集と終了コードだけを担う。

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { ROOT_DIR } from "../lib/runtime.js";
import {
  buildDanglingCommand,
  collectFailures,
  DELETION_STATUS_ARGS,
  parseSnapshot,
  selfDestructTargets,
} from "./verify.js";

const SELF_DIR = path.dirname(fileURLToPath(import.meta.url));
const SNAPSHOT_PATH = path.join(ROOT_DIR, "tmp/sample-removal.json");

/**
 * コマンドを走らせ、標準出力を返す。非 0 で終わっても、出ていた標準出力を返す。
 *
 * @param command - 起動するコマンド
 * @param args - コマンドの引数
 * @returns 標準出力。得られなければ空文字
 */
/* istanbul ignore next -- CLI entry。起動経路は make setup-remove-sample と purge-verify が実地で通す。 */
function readCommand(command: string, args: string[]): string {
  try {
    return execFileSync(command, args, { cwd: ROOT_DIR, encoding: "utf8" });
  } catch (error) {
    return (error as { stdout?: string }).stdout ?? "";
  }
}

/** 検証ツール自身とスナップショットを消す。 */
/* istanbul ignore next -- CLI entry（理由は `readCommand` と同じ）。 */
function selfDestruct(): void {
  for (const target of selfDestructTargets(SELF_DIR, SNAPSHOT_PATH)) {
    fs.rmSync(target, { force: true, recursive: true });
  }
}

/** 入力を集めて検証し、失敗があれば非 0 で終わり、成功なら自消滅する。 */
/* istanbul ignore next -- CLI entry（理由は `readCommand` と同じ）。 */
function main(): void {
  console.log("🔍 サンプル破棄の検証を開始します（過不足・置き直し・残留参照・道具の自消滅）。");

  const snapshot = parseSnapshot(fs.readFileSync(SNAPSHOT_PATH, "utf8"));
  const failures = collectFailures({
    ...snapshot,
    pathExists: (relativePath) => fs.existsSync(path.join(ROOT_DIR, relativePath)),
    gitStatusPorcelain: execFileSync("git", DELETION_STATUS_ARGS, {
      cwd: ROOT_DIR,
      encoding: "utf8",
    }),
    makeHelpOutput: readCommand("make", ["help"]),
    danglingHits: readCommand("bash", ["-c", buildDanglingCommand(snapshot.danglingPattern)]),
  });

  if (failures.length > 0) {
    console.error("❌ サンプル破棄の検証に失敗しました:");
    for (const failure of failures) {
      console.error(`  - ${failure}`);
    }
    process.exit(1);
  }

  selfDestruct();
  console.log("✅ 過不足なく破棄され、残留も無いことを確認しました。検証ツールも自消滅しました。");
}

try {
  main();
} catch (error) {
  console.error(`❌ 検証エラー: ${(error as Error).message}`);
  process.exit(1);
}
