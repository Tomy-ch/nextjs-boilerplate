#!/usr/bin/env node

// 打刻された開発の窓の、段の区間と所見を報告する入口。
//
//   closed-loop            すべての窓を報告する
//
// 打刻は `.agents/closed-loop/marks.sh` が刻み、置き場は追跡外の `tmp/closed-loop/marks/` である。
// ここは読むだけで、何も刻まない。
//
// **決定的な集計だけを行い、モデルを使わない**。区間・回数・順序は数えるものであって
// 解釈するものではなく、この層の数は監査できる。「何が難しかったか」は別の段の仕事である。
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { errorMessage } from "../lib/error-message.js";
import { collectWindows, type MarksReader, toWorktreePaths } from "./marks-store.js";
import { reportAll, reportTranscript, reportWindowObservation } from "./report.js";
import { countEvents, neverInvoked } from "./transcript.js";
import { readWindowObservation } from "./window-observation.js";

/** 打刻の置き場（リポジトリルート相対）。 */
const MARKS_DIR = "tmp/closed-loop/marks";

/** 宣言されたスキルの置き場（リポジトリルート相対）。 */
const SKILLS_DIR = ".claude/skills";

const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..");

const reader: MarksReader = {
  listWindowIds: (root) => {
    const dir = path.join(root, MARKS_DIR);

    return fs.existsSync(dir)
      ? fs
          .readdirSync(dir, { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map((entry) => entry.name)
      : [];
  },
  readMark: (root, id, name) => {
    const file = path.join(root, MARKS_DIR, id, name);

    return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
  },
};

/**
 * このリポジトリの作業ツリー。
 *
 * @remarks
 * 打刻も記録も**作業ツリーごとに割れます** —— 打刻は追跡外の `tmp/` に置かれ、記録の置き場は
 * セッションを開いたディレクトリから導かれるためです。窓を数え落とさないために全部を読みますが、
 * **どれがこのリポジトリのものかを決めるのは git です**。名前の似たディレクトリを拾うと、範囲の境界が推測になります。
 *
 * git が答えられなければ、いま居る作業ツリーだけを見ます。
 *
 * @returns 作業ツリーのルートの絶対パス
 */
function workingTreeRoots(): readonly string[] {
  try {
    return toWorktreePaths(
      execFileSync("git", ["worktree", "list", "--porcelain"], {
        cwd: REPO_ROOT,
        encoding: "utf8",
      }),
    );
  } catch {
    return [REPO_ROOT];
  }
}

/**
 * 宣言されているスキルの名前。
 *
 * @returns スキルのディレクトリ名を名前順に並べたもの。置き場が無ければ空
 */
function declaredSkills(): readonly string[] {
  const dir = path.join(REPO_ROOT, SKILLS_DIR);

  if (!fs.existsSync(dir)) {
    return [];
  }

  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/** 窓の段の区間と、記録の数え上げを端末へ報告する。 */
function main(): void {
  const windows = collectWindows(workingTreeRoots(), reader);
  for (const line of reportAll(windows)) {
    console.log(line);
  }

  const observed = windows.map((window) => ({ window, ...readWindowObservation(window) }));
  for (const { window, observation } of observed) {
    let client = "出所未確認";
    if (window.codex) {
      client = "Codex";
    } else if (window.claude) {
      client = "Claude Code";
    }
    console.log(reportWindowObservation(observation, client));
  }

  const events = observed.flatMap(({ claudeEvents }) => claudeEvents);
  const counts = countEvents(events);
  const declared = declaredSkills();
  const observedWindows = observed.filter(({ claudeEvents }) => claudeEvents.length > 0).length;
  for (const line of reportTranscript(counts, {
    events: events.length,
    windows: observedWindows,
    declared,
    never: neverInvoked(declared, counts),
  })) {
    console.log(line);
  }
}

/* istanbul ignore next -- CLI entry。起動経路は make closed-loop-report が実地で通す。 */
try {
  main();
} catch (error) {
  console.error(`❌ ${errorMessage(error)}`);
  process.exit(1);
}
