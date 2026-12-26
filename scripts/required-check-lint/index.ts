#!/usr/bin/env node

// 必須ステータスチェックの context を報告できるワークフロー定義かを検査する
// CLI 入口。なぜ報告されないと困るのか、何を落とすのかは required-checks.ts が持つ。
import { readFileSync } from "node:fs";
import path from "node:path";

import { readDirOrEmpty } from "../lib/composite-action-files.js";
import { listWorkflowFiles, WORKFLOW_DIR } from "../lib/workflow-files.js";
import {
  EXPECTED_RULESETS,
  inspectRulesets,
  readWorkflowContexts,
  selectRulesetFiles,
} from "./required-checks.js";

const RULESETS_DIR = ".github/settings/rulesets";

/** ruleset とワークフローの宣言を突き合わせ、必須 context の報告条件を検査する。 */
function main(): void {
  const inspections = inspect(process.cwd());

  const failed = inspections.filter(({ violations }) => violations.length > 0);
  for (const { file, violations } of failed) {
    console.error(`❌ ${file} の必須 context が報告されない形になっています`);
    for (const violation of violations) console.error(`   ${violation}`);
  }
  if (failed.length > 0) process.exit(1);

  for (const { file, required } of inspections) {
    console.log(
      required === null
        ? `・${file}: 必須 context を持ちません`
        : `✅ ${file}: 必須 context ${required.length} 件はすべての PR で報告されます`,
    );
  }
}

/**
 * 宣言とワークフローを読んで検査する。読めなければ終了コード 2 で終える。
 *
 * @param root - リポジトリルート
 * @returns 宣言ごとの検査結果
 */
function inspect(root: string): ReturnType<typeof inspectRulesets> {
  try {
    const names = readDirOrEmpty(path.join(root, RULESETS_DIR))
      .filter((entry) => !entry.isDirectory())
      .map((entry) => entry.name);
    const rulesets = selectRulesetFiles(RULESETS_DIR, names).map((file) => ({
      file,
      source: readFileSync(path.join(root, file), "utf8"),
    }));

    const files = listWorkflowFiles(root);
    if (files.length === 0) {
      abort(`${WORKFLOW_DIR} にワークフローが 1 件もありません`);
    }
    const workflows = files.map((file) =>
      readWorkflowContexts(file, readFileSync(path.join(root, file), "utf8")),
    );

    return inspectRulesets(rulesets, workflows, EXPECTED_RULESETS);
  } catch (error) {
    abort(message(error));
  }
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
