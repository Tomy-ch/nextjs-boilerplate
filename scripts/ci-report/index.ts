#!/usr/bin/env node

// 検査が落ちたときに人へ渡す文面を組み立てる入口。
//
//   issue-body   --kind tool-output|authored --evidence <file> --note <file>
//                [--heading <text>] [--run-url <url>]
//   review-block --kind story|screen --ids <csv> --head-ref <branch> --heading <text>
//                --lead <text> [--run-id <id>]
//
// どちらも標準出力へ書く。文面そのもの（案内の散文）は呼び出し側が持ち、ここが持つのは
// 並べ方と、貼れる値かどうかの判定である。
import { readFileSync } from "node:fs";

import { parseOptions, requireOption } from "../lib/cli-options.js";
import { composeIssueBody, type IssueEvidence } from "../lib/issue-body.js";
import { composeReviewBlock } from "../lib/review-block.js";

/**
 * 失敗を出して終了コード 1 で終える。
 *
 * @param message - 出す文言
 */
function fail(message: string): never {
  console.error(`❌ ${message}`);
  process.exit(1);
}

/**
 * issue の本文を組み立てる。
 *
 * @param options - 解釈済みの引数
 * @returns issue の本文
 * @throws 必須の引数が無いとき、ファイルを読めないとき、本文として組めないとき
 */
function issueBody(options: Map<string, string>): string {
  const kind = requireOption(options, "kind");

  if (kind !== "tool-output" && kind !== "authored") {
    fail(`--kind は tool-output か authored です: ${kind}`);
  }

  const evidence: IssueEvidence = {
    kind,
    text: readFileSync(requireOption(options, "evidence"), "utf8").trimEnd(),
  };

  return composeIssueBody({
    heading: options.get("heading"),
    evidence,
    runUrl: options.get("run-url"),
    note: readFileSync(requireOption(options, "note"), "utf8").trimEnd(),
  });
}

/**
 * 見直しへの案内の塊を組み立てる。
 *
 * @param options - 解釈済みの引数
 * @returns 案内の塊。載せるものが無ければ空文字
 * @throws 必須の引数が無いとき、貼れない値を受け取ったとき
 */
function reviewBlock(options: Map<string, string>): string {
  return composeReviewBlock({
    kind: requireOption(options, "kind"),
    ids: requireOption(options, "ids"),
    headRef: requireOption(options, "head-ref"),
    runId: options.get("run-id"),
    heading: requireOption(options, "heading"),
    lead: requireOption(options, "lead"),
  });
}

/** サブコマンドに応じた文面を標準出力へ書く。 */
function main(): void {
  const [command, ...rest] = process.argv.slice(2);
  const options = parseOptions(rest);

  if (command === "issue-body") {
    process.stdout.write(issueBody(options));

    return;
  }

  if (command === "review-block") {
    const block = reviewBlock(options);

    if (block !== "") {
      process.stdout.write(`${block}\n`);
    }

    return;
  }

  fail("usage: ci-report issue-body | ci-report review-block");
}

try {
  main();
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}
