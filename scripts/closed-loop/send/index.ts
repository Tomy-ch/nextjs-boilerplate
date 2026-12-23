#!/usr/bin/env node

// 閉じた窓を、このリポジトリの issue トラッカーへ送出する入口。
//
//   closed-loop-send             送る
//   closed-loop-send --dry-run   集計を表示する。issue は投稿しない
//   closed-loop-send --summary   会話の抜粋を Claude CLI に渡し、読解結果を含める
//
// 送出先は `.git` の remote から導く（[remote.ts](../remote.ts)）。**設定項目で宛先を持たない**
// —— このリポジトリが押している先そのものが、決定の言う issue トラッカーである
// （[README](../../README.md)）。
//
// 既定では集計だけを使う。Claude Code の窓は `--summary` を明示すると、
// `--dry-run` でも候補の抜粋を Claude CLI に渡す。
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { errorMessage } from "../../lib/error-message.js";
import { type Candidate, selectCandidates } from "../candidates.js";
import { issueTitle, renderIssueBody } from "../issue.js";
import {
  type ClosedLoopWindow,
  collectWindows,
  type MarksReader,
  toWorktreePaths,
} from "../marks-store.js";
import { issueNumberFrom, toRepoSlug } from "../remote.js";
import { parseSent, selectSendWindows, type SentIndex, withSent } from "../sent-index.js";
import { buildPrompt, issueLabels, parseSummary, readingGap, type Summary } from "../summarize.js";
import { readWindowObservation } from "../window-observation.js";

/** 打刻の置き場（作業ツリー相対）。 */
const MARKS_DIR = "tmp/closed-loop/marks";

/** 送出済みの索引（作業ツリー相対、追跡外）。 */
const INDEX_FILE = ".agents/private/closed-loop-sent.json";

const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..", "..");

const DRY_RUN = process.argv.includes("--dry-run");

/** 読解を省く。モデルを呼べない環境と、呼びたくないときの両方に使う。 */
const NO_SUMMARY = !process.argv.includes("--summary") || process.argv.includes("--no-summary");

/**
 * 読解に許さない道具。
 *
 * @remarks
 * 読解に要るのは**渡したプロンプトだけ**なので、外界へ出る手段は落とします。許可側を空に
 * しても効かないので、**拒否側で列挙**します。
 */
const SUMMARY_DENIED_TOOLS = "Read Bash Glob Grep Edit Write NotebookEdit WebFetch WebSearch Task";

/** 読解の待ち時間。越えたら読解なしとして進む —— 送出を止めない。 */
const SUMMARY_TIMEOUT_MS = 180_000;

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
 * リポジトリの根で git を走らせる。
 *
 * @param args - git に渡す引数
 * @returns 標準出力の前後の空白を除いたもの
 * @throws git が失敗したとき
 */
function git(args: readonly string[]): string {
  return execFileSync("git", args, { cwd: REPO_ROOT, encoding: "utf8" }).trim();
}

/**
 * このリポジトリの作業ツリー。git が答えられなければ、いま居るものだけ。
 *
 * @returns 作業ツリーのパス
 */
function workingTreeRoots(): readonly string[] {
  try {
    return toWorktreePaths(git(["worktree", "list", "--porcelain"]));
  } catch {
    return [REPO_ROOT];
  }
}

/**
 * 索引の置き場。窓が作業ツリーに散っても、索引は本体に 1 つだけ持つ。
 *
 * @returns 索引ファイルのパス
 */
function indexFile(): string {
  try {
    return path.join(
      git(["rev-parse", "--path-format=absolute", "--git-common-dir"]),
      "..",
      INDEX_FILE,
    );
  } catch {
    return path.join(REPO_ROOT, INDEX_FILE);
  }
}

/**
 * 送出済みの索引を読む。読めなければ空の索引として扱う。
 *
 * @param file - 索引ファイルのパス
 * @returns 索引
 */
function readIndex(file: string): SentIndex {
  try {
    return parseSent(JSON.parse(fs.readFileSync(file, "utf8")));
  } catch {
    return parseSent(undefined);
  }
}

/**
 * 送出済みの索引を書く。置き場のディレクトリが無ければ作る。
 *
 * @param file - 索引ファイルのパス
 * @param index - 書く索引
 */
function writeIndex(file: string, index: SentIndex): void {
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(index, null, 2)}\n`);
  fs.renameSync(temporary, file);
}

/**
 * issue を 1 件立て、その番号を返す。
 *
 * @remarks
 * `gh` の出力は issue の URL なので、末尾の数だけを取ります。数として読めなければ
 * **投稿は成ったが番号が分からない**状態であり、索引に嘘を書くより例外で止めるほうが安全です
 * —— 止まれば人が見て、同じ窓が二度立っても題で気づけます。
 *
 * @param slug - 送出先の `owner/repo`
 * @param title - issue の題
 * @param body - issue の本文
 * @param labels - 付けるラベル
 * @returns 立った issue の番号
 * @throws `gh` が失敗したとき、返った URL から番号を読めないとき
 */
function createIssue(slug: string, title: string, body: string, labels: readonly string[]): number {
  const args = ["issue", "create", "-R", slug, "-t", title, "-F", "-"];

  for (const label of labels) {
    args.push("-l", label);
  }

  return issueNumberFrom(
    execFileSync("gh", args, {
      encoding: "utf8",
      input: body,
    }).trim(),
  );
}

/**
 * Claude CLI で読解する。呼べない・失敗した・時間切れなら `undefined`。
 *
 * @remarks
 * **リポジトリの外で走らせます。**中で走らせると 2 つ壊れます —— `SessionEnd` のフックが発火して
 * **いま観測している窓が閉じられ**、1 つの作業が 2 窓に割れます。加えて `.claude/settings.json` の
 * 広い `allow` を継承し、リポジトリ内のファイルへ到達できてしまいます。
 *
 * stderr は捨てます。設定の警告などが混ざると本文の解析が壊れ、**読解の成否と関係の無い出力で
 * 節が欠けます**。
 *
 * @param prompt - 読解を求める問い
 * @param candidates - 渡した候補。逐語の検査に使う
 * @returns 読み分けた読解。呼べない・失敗した・時間切れなら `undefined`
 */
function readWithModel(prompt: string, candidates: readonly Candidate[]): Summary | undefined {
  try {
    const output = execFileSync(
      "claude",
      ["-p", prompt, "--disallowed-tools", SUMMARY_DENIED_TOOLS],
      {
        cwd: os.tmpdir(),
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: SUMMARY_TIMEOUT_MS,
      },
    );

    return parseSummary(output, candidates);
  } catch {
    return undefined;
  }
}

/**
 * 観測窓に対応する Issue の送出内容を組み立てる。
 * @param window - 送出対象の観測窓
 * @param measured - 候補判定で読み取った観測。未取得の場合はこの段階で読む。
 * @returns タイトル、本文、読解できなかった理由の分類と読解結果
 */
function prepareIssue(window: ClosedLoopWindow, measured = readWindowObservation(window)) {
  const { observation, claudeEvents, hasMaterial } = measured;
  const noSummary = NO_SUMMARY || window.codex !== undefined;
  let summary: Summary | undefined;
  if (!noSummary && hasMaterial) {
    const candidates = selectCandidates(claudeEvents);
    summary = readWithModel(buildPrompt(observation, candidates), candidates);
  }
  const gap = readingGap(summary, hasMaterial, noSummary);
  const title = issueTitle(window);
  const body = renderIssueBody(window, observation, summary, gap);
  return { title, body, gap, summary };
}

/**
 * 未送出の閉じた窓を issue として立て、索引に記録する。
 *
 * @param file - 送出済みインデックスのパス
 * @throws origin から GitHub の送出先を導けないとき
 */
function deliver(file: string): void {
  const origin = git(["remote", "get-url", "origin"]);
  const slug = toRepoSlug(origin);

  if (slug === null) {
    throw new Error(`origin から GitHub の送出先を導けませんでした: ${origin}`);
  }

  let index = readIndex(file);
  const roots = workingTreeRoots();
  const { pending, excluded } = selectSendWindows(
    collectWindows(roots, reader),
    index,
    readWindowObservation,
  );
  console.log(
    `送出対象外: 送出済み ${excluded.sent} 件 / 開いている窓 ${excluded.open} 件` +
      ` / 段階打刻なし・失敗と中断は観測上0件 ${excluded.noStumble} 件` +
      ` / 段階打刻なし・観測不足 ${excluded.unmeasured} 件`,
  );

  if (pending.length === 0) {
    console.log("送る窓はありません");

    return;
  }

  console.log(`送出先: ${slug} / 対象: ${pending.length} 件`);

  for (const { window, measured } of pending) {
    const { title, body, gap, summary } = prepareIssue(window, measured);

    if (DRY_RUN) {
      console.log(`\n--- ${title}  [${gap}]`);
      console.log(body);

      continue;
    }

    const number = createIssue(slug, title, body, issueLabels(summary));

    // 索引は投稿の後に書く。先に書くと、投稿に失敗した窓が送出済みとして残る。
    index = withSent(index, {
      windowId: window.id,
      issue: number,
      sentAt: Math.floor(Date.now() / 1000),
    });
    writeIndex(file, index);
    console.log(`  #${number} ${title}  [${gap}]`);
  }
}

/**
 * 送出済みインデックスを共有するプロセスを排他する。
 * @param directory - インデックスと同じ場所のロックディレクトリ
 * @returns ロックを取得できた場合は true
 */
function acquireSendLock(directory: string): boolean {
  try {
    fs.mkdirSync(directory);
    return true;
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
  }
  try {
    if (Date.now() - fs.statSync(directory).mtimeMs < 30 * 60 * 1000) return false;
    fs.rmdirSync(directory);
    fs.mkdirSync(directory);
    return true;
  } catch {
    return false;
  }
}

/**
 * 送出済みインデックスのロックを管理して送出を起動する。
 */
function main(): void {
  const file = indexFile();
  if (DRY_RUN) {
    deliver(file);
    return;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const lock = `${file}.lock`;
  if (!acquireSendLock(lock)) return;
  try {
    deliver(file);
  } finally {
    fs.rmdirSync(lock);
  }
}

/* istanbul ignore next -- CLI entry。起動経路は make closed-loop-send が実地で通す。 */
try {
  main();
} catch (error) {
  console.error(`❌ ${errorMessage(error)}`);
  process.exit(1);
}
