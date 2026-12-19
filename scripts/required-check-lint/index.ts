#!/usr/bin/env node

// 必須ステータスチェックに登録した context が、すべての PR で実際に報告されるかを検査する
// CLI 入口。なぜ報告されないと困るのか、何を落とすのかは required-checks.ts が持つ。
import { readFileSync } from "node:fs";
import path from "node:path";

import { listWorkflowFiles, WORKFLOW_DIR } from "../lib/workflow-files.js";
import {
  findViolations,
  readRequiredContexts,
  readWorkflowContexts,
  type WorkflowContexts,
} from "./required-checks.js";

const SETTINGS_FILE = ".github/settings/branch-protection.json";

/** ruleset と全 workflow を読み、必須 context が報告され続けるかを検査して報告する。 */
function main(): void {
  const root = process.cwd();

  const required = read(path.join(root, SETTINGS_FILE), (source) => {
    try {
      return readRequiredContexts(source);
    } catch (error) {
      abort(`${SETTINGS_FILE}: ${message(error)}`);
    }
  });

  const files = listWorkflowFiles(root);
  if (files.length === 0) {
    abort(`${WORKFLOW_DIR} にワークフローが 1 件もありません`);
  }

  const workflows: WorkflowContexts[] = files.map((file) =>
    read(path.join(root, file), (source) => {
      try {
        return readWorkflowContexts(file, source);
      } catch (error) {
        abort(message(error));
      }
    }),
  );

  const violations = findViolations(required, workflows);
  if (violations.length > 0) {
    console.error(`❌ ${SETTINGS_FILE} の必須 context が報告されない形になっています`);
    for (const violation of violations) console.error(`   ${violation}`);
    process.exit(1);
  }

  console.log(`✅ 必須 context ${required.length} 件はすべての PR で報告されます`);
}

/**
 * ファイルを読んで解釈する。読めなければ終了コード 2 で終える。
 *
 * @typeParam T - 解釈した結果の型
 * @param file - 読むファイル
 * @param parse - 中身を解釈する関数
 * @returns 解釈した結果
 */
function read<T>(file: string, parse: (source: string) => T): T {
  let source: string;
  try {
    source = readFileSync(file, "utf8");
  } catch {
    abort(`${file} を読めません（リポジトリルートで実行してください）`);
  }
  return parse(source);
}

/**
 * 投げられた値から文言を取り出す。
 *
 * @param error - 投げられた値
 * @returns `Error` ならその message、それ以外は文字列にしたもの
 */
function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * 検査そのものが成立していないことを出して終える。
 *
 * @remarks
 * 規約違反 (exit 1) と区別して exit 2 で落とす。
 *
 * @param text - 出す文言
 */
function abort(text: string): never {
  console.error(`❌ ${text}`);
  process.exit(2);
}

main();
