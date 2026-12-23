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
import { type CodexCounts, countCodexEvents, isCodexTranscriptPath } from "../codex.js";
import { type Event, parseTranscript, withinWindow } from "../events.js";
import { issueTitle, renderIssueBody } from "../issue.js";
import {
  type ClosedLoopWindow,
  collectWindows,
  type MarksReader,
  toWorktreePaths,
} from "../marks-store.js";
import { toObservation } from "../observation.js";
import { markAt } from "../phases.js";
import { issueNumberFrom, toRepoSlug } from "../remote.js";
import { parseSent, type SentIndex, unsent, withSent } from "../sent-index.js";
import { buildPrompt, issueLabels, parseSummary, readingGap, type Summary } from "../summarize.js";
import { countEvents, toProjectSlug } from "../transcript.js";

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
 * Codex が管理する記録への実パスを得る。
 * @remarks 終了時に記録がアーカイブへ移動する場合がある。別名の記録を探索せず、元のファイル名で照合する。
 * @param source - 窓に記録した Codex の参照
 * @returns 許可した保管先にある記録の実パス
 */
function codexFile(source: NonNullable<ClosedLoopWindow["codex"]>): string | undefined {
  const { CODEX_HOME: codexHome } = process.env;
  const home = path.resolve(codexHome || path.join(os.homedir(), ".codex"));
  const sessions = path.join(home, "sessions");
  const archives = path.join(home, "archived_sessions");
  const recorded = source.transcriptPath;
  if (![sessions, archives].some((directory) => isCodexTranscriptPath(directory, recorded))) {
    return undefined;
  }
  const candidate = fs.existsSync(recorded)
    ? recorded
    : path.join(archives, path.basename(recorded));
  const file = fs.realpathSync(candidate);
  for (const directory of [sessions, archives]) {
    if (fs.existsSync(directory) && isCodexTranscriptPath(fs.realpathSync(directory), file)) {
      return file;
    }
  }
  return undefined;
}

/**
 * 記録の作業ディレクトリが対象の Git 作業ツリーに属するか調べる。
 * @param root - 作業ツリーの実パス
 * @param cwd - 記録内の作業ディレクトリ
 * @returns 同じ作業ツリーに属する場合は true
 */
function ownsDirectory(root: string, cwd: string): boolean {
  if (!path.isAbsolute(cwd)) return false;
  try {
    const candidate = fs.realpathSync(cwd);
    const relative = path.relative(root, candidate);
    if (relative === ".." || relative.startsWith(`..${path.sep}`)) return false;
    const checkout = execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd: candidate,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trimEnd();
    return fs.realpathSync(checkout) === root;
  } catch {
    return false;
  }
}

/**
 * 対象セッションの記録を読み、閉じた窓の件数を集計する。
 * @param source - 窓と記録の対応
 * @param from - 窓を開いた epoch 秒
 * @param to - 窓を閉じた epoch 秒
 * @returns 観測できた集計値
 */
function readCodexCounts(
  source: NonNullable<ClosedLoopWindow["codex"]>,
  from: number | null,
  to: number | null,
): CodexCounts | undefined {
  if (from === null || to === null) return undefined;
  try {
    const file = codexFile(source);
    if (file === undefined) return undefined;
    const fd = fs.openSync(
      file,
      fs.constants.O_RDONLY | fs.constants.O_NONBLOCK | fs.constants.O_NOFOLLOW,
    );
    try {
      if (!fs.fstatSync(fd).isFile()) return undefined;
      const root = fs.realpathSync(source.root);
      const owned = new Map<string, boolean>();
      return countCodexEvents(fs.readFileSync(fd, "utf8"), {
        id: source.sessionId,
        from,
        to,
        /**
         * 同じディレクトリの所属判定を再利用する。
         * @param cwd - 記録内の作業ディレクトリ
         * @returns 対象の作業ツリーに属する場合は true
         */
        ownsDirectory(cwd) {
          const known = owned.get(cwd);
          if (known !== undefined) return known;
          const result = ownsDirectory(root, cwd);
          owned.set(cwd, result);
          return result;
        },
      });
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return undefined;
  }
}

/**
 * 窓に紐づく Claude の記録から、出所を照合できた出来事を取得します。
 *
 * @param source - 窓に記録したセッション、作業ツリー、記録ファイル
 * @param from - 窓を開いた時刻（epoch 秒）
 * @param to - 窓を閉じた時刻（epoch 秒）
 * @returns 対象の記録を読めなければ空の出来事列
 */
function readClaudeEvents(
  source: NonNullable<ClosedLoopWindow["claude"]>,
  from: number,
  to: number,
): readonly Event[] {
  if (!/^[A-Za-z0-9_-]+$/.test(source.sessionId)) return [];

  try {
    const { CLAUDE_CONFIG_DIR: configDir } = process.env;
    const projects = path.resolve(configDir || path.join(os.homedir(), ".claude"), "projects");
    const slug = toProjectSlug(source.root);
    const expected = path.join(projects, slug);
    const recorded = source.transcriptPath;
    if (path.dirname(recorded) !== expected || path.extname(recorded) !== ".jsonl") return [];
    const project = path.join(fs.realpathSync(projects), slug);
    const file = path.join(project, path.basename(recorded));
    if (fs.realpathSync(recorded) !== file) return [];

    const fd = fs.openSync(
      file,
      fs.constants.O_RDONLY | fs.constants.O_NONBLOCK | fs.constants.O_NOFOLLOW,
    );
    try {
      if (!fs.fstatSync(fd).isFile()) return [];
      const root = fs.realpathSync(source.root);
      const owned = new Map<string, boolean>();
      const events = parseTranscript(fs.readFileSync(fd, "utf8").split("\n"), {
        sessionId: source.sessionId,
        ownsDirectory(cwd) {
          const known = owned.get(cwd);
          if (known !== undefined) return known;
          const result = ownsDirectory(root, cwd);
          owned.set(cwd, result);
          return result;
        },
      });
      return withinWindow(events, from, to);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return [];
  }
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
 * @returns タイトル、本文、読解できなかった理由の分類と読解結果
 */
function prepareIssue(window: ClosedLoopWindow) {
  const openedAt = markAt(window, "openedAt");
  const closedAt = markAt(window, "closedAt");
  const source = window.codex;
  const inWindow =
    source === undefined && window.claude !== undefined && openedAt !== null && closedAt !== null
      ? readClaudeEvents(window.claude, openedAt, closedAt)
      : [];
  const codexCounts =
    source === undefined ? undefined : readCodexCounts(source, openedAt, closedAt);
  const hasMaterial = inWindow.length > 0 || codexCounts !== undefined;
  const noSummary = NO_SUMMARY || source !== undefined;
  const observation = {
    ...toObservation(window, inWindow.length > 0 ? countEvents(inWindow) : undefined),
    ...(source === undefined ? {} : { client: "codex" as const, ...codexCounts }),
  };
  let summary: Summary | undefined;
  if (!noSummary && hasMaterial) {
    const candidates = selectCandidates(inWindow);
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
  const pending = unsent(collectWindows(roots, reader), index);

  if (pending.length === 0) {
    console.log("送る窓はありません（閉じていて、段を越えていて、未送出のもの）");

    return;
  }

  console.log(`送出先: ${slug} / 対象: ${pending.length} 件`);

  for (const window of pending) {
    const { title, body, gap, summary } = prepareIssue(window);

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
