#!/usr/bin/env node

// 閉じた窓を、このリポジトリの issue トラッカーへ送出する入口。
//
//   closed-loop-send             送る
//   closed-loop-send --dry-run   集計を表示する。issue は投稿しない
//   closed-loop-send --status    送出候補と直近の失敗をローカルで表示する
//   closed-loop-send --no-summary 読解を省き、集計だけを送る
//
// 送出先は `.git` の remote から導く（[remote.ts](../remote.ts)）。**設定項目で宛先を持たない**
// —— このリポジトリが押している先そのものが、決定の言う issue トラッカーである
// （[README](../../README.md)）。
//
// issue に載せるのは集計と読解の結果。Claude Code の窓では、選んだ抜粋を手元の Claude CLI に渡して
// 読解する。投稿する本文を確かめられるよう、`--dry-run` でも同じ読解を行う。
import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { type Candidate, selectMaterial } from "../candidates.js";
import {
  type DeliveryAction,
  type DeliveryFailure,
  deliveryAction,
  type FailureStage,
  isWindowId,
  parseCreateResponse,
  parseFailure,
  parseIssuePages,
} from "../delivery.js";
import { issueTitle, renderIssueBody } from "../issue.js";
import {
  type ClosedLoopWindow,
  collectWindows,
  type MarksReader,
  toWorktreePaths,
} from "../marks-store.js";
import { toRepoSlug } from "../remote.js";
import { parseSent, type SentIndex, selectSendWindows, withSent } from "../sent-index.js";
import { buildPrompt, issueLabels, parseSummary, readingGap, type Summary } from "../summarize.js";
import { countEvents, declaredCalls } from "../transcript.js";
import { readWindowObservation } from "../window-observation.js";

/** 打刻の置き場（作業ツリー相対）。 */
const MARKS_DIR = "tmp/closed-loop/marks";

/** 送出済みの索引（作業ツリー相対、追跡外）。 */
const INDEX_FILE = ".agents/private/closed-loop-sent.json";

const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..", "..");

const DRY_RUN = process.argv.includes("--dry-run");
const STATUS = process.argv.includes("--status");
const BACKGROUND = process.argv.includes("--background");
const GITHUB_TIMEOUT_MS = 30_000;
const LOCK_STALE_MS = 30 * 60 * 1000;
const EMPTY_INDEX: SentIndex = { entries: [] };
const LAUNCH_FAILURE = "tmp/closed-loop/send-launch-failure";

type IndexState =
  | { readonly kind: "ready"; readonly index: SentIndex }
  | { readonly kind: "missing" | "corrupt"; readonly index: SentIndex };

class DeliveryError extends Error {
  readonly stage: FailureStage;

  constructor(stage: FailureStage) {
    super(stage);
    this.stage = stage;
  }
}

/**
 * 外部のエラー内容を診断へ渡さず、失敗した段階だけを伝える。
 * @typeParam T - 操作の結果
 * @param stage - 操作に対応する診断用の分類
 * @param operation - 実行する操作
 * @returns 成功時の結果
 * @throws 操作が失敗したとき
 */
function atStage<T>(stage: FailureStage, operation: () => T): T {
  try {
    return operation();
  } catch {
    throw new DeliveryError(stage);
  }
}

/**
 * ファイルやプロセス操作のエラー分類を確認する。
 * @param error - 捕捉した値
 * @param code - 判定するシステムエラーコード
 * @returns 同じ分類なら真
 */
function errorCode(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}

/**
 * 診断に出せる定型の分類を得る。
 * @param error - 捕捉した値
 * @returns 記録する送出段階
 */
function stageOf(error: unknown): FailureStage {
  return error instanceof DeliveryError ? error.stage : "prepare";
}

/** 読解を省く。モデルを呼べない環境と、呼びたくないときの両方に使う。 */
const NO_SUMMARY = process.argv.includes("--no-summary");

/**
 * 読解に使う Claude CLI の引数。
 *
 * @remarks
 * 読解に要るのは**渡したプロンプトだけ**なので、道具・MCP・手元の設定や記憶を読み込ませません。
 * 読み込むと、選別を通っていない内容が公開する本文へ混ざりえます。
 */
const SUMMARY_ARGS = [
  "-p",
  "--safe-mode",
  "--tools",
  "",
  "--strict-mcp-config",
  "--no-session-persistence",
];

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
  return execFileSync("git", args, {
    cwd: REPO_ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}

/**
 * 索引と送出候補を共有する作業ツリーを得る。
 *
 * @returns 作業ツリーのパス
 * @throws Git から作業ツリーの集合を確定できないとき
 */
function workingTreeRoots(): readonly string[] {
  const roots = toWorktreePaths(git(["worktree", "list", "--porcelain"]));
  if (roots.length === 0) throw new DeliveryError("location");
  return roots;
}

/**
 * 索引の置き場。窓が作業ツリーに散っても、索引は本体に 1 つだけ持つ。
 *
 * @returns 索引ファイルのパス
 * @throws 複数の作業ツリーで共有する場所を解決できないとき
 */
function indexFile(): string {
  const common = git(["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  if (!path.isAbsolute(common)) throw new DeliveryError("location");
  return path.join(common, "..", INDEX_FILE);
}

/**
 * 送出済みの索引を読み、未作成と破損を区別する。
 *
 * @param file - 索引ファイルのパス
 * @returns 索引の状態と利用できる項目
 * @throws 存在する索引の読み取りに失敗したとき
 */
function readIndex(file: string): IndexState {
  let raw: string;
  try {
    raw = fs.readFileSync(file, "utf8");
  } catch (error) {
    if (errorCode(error, "ENOENT")) return { kind: "missing", index: EMPTY_INDEX };
    throw new DeliveryError("index-read");
  }
  try {
    return { kind: "ready", index: parseSent(JSON.parse(raw)) };
  } catch {
    return { kind: "corrupt", index: EMPTY_INDEX };
  }
}

/**
 * 送出済みの索引を更新する。共有ロックを取得した送出処理が呼ぶ。
 *
 * @param file - 索引ファイルのパス
 * @param index - 書く索引
 * @throws 索引を更新できないとき
 */
function writeIndex(file: string, index: SentIndex): void {
  atStage("index-write", () => replaceFile(file, `${JSON.stringify(index, null, 2)}\n`));
}

/**
 * 読み手から途中の内容が見えないようファイルを置き換える。
 * @param file - 置換先
 * @param contents - 置換後の内容
 */
function replaceFile(file: string, contents: string): void {
  const temporary = `${file}.${randomUUID()}.tmp`;
  fs.writeFileSync(temporary, contents, { mode: 0o600, flag: "wx" });
  try {
    fs.renameSync(temporary, file);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

/**
 * GitHub の読み取りを非対話で実行し、診断に外部出力を渡さない。
 * @param args - gh の読み取り引数
 * @returns JSON の応答
 * @throws GitHub の読み取りが失敗したとき
 */
function gh(args: readonly string[]): string {
  return execFileSync("gh", args, {
    cwd: REPO_ROOT,
    encoding: "utf8",
    env: { ...process.env, GH_HOST: "github.com", GH_PROMPT_DISABLED: "1" },
    stdio: ["ignore", "pipe", "ignore"],
    timeout: GITHUB_TIMEOUT_MS,
    maxBuffer: 16 * 1024 * 1024,
  }).trim();
}

/**
 * 照合に必要な全状態の Issue を、制限付きの応答単位で取得する。
 * @param slug - origin に由来する送出先
 * @returns 最後まで取得する Issue のページ列
 * @throws 完全なページを取得できないとき
 */
function* issuePages(slug: string): Generator<unknown> {
  for (let page = 1; ; page++) {
    const rows: unknown = JSON.parse(
      gh([
        "api",
        "--hostname",
        "github.com",
        "--method",
        "GET",
        `repos/${slug}/issues?state=all&sort=created&direction=asc&per_page=100&page=${page}`,
      ]),
    );
    if (!Array.isArray(rows) || rows.length > 100) throw new DeliveryError("lookup");
    yield rows;
    if (rows.length < 100) return;
  }
}

/**
 * 試行印を保存した窓の Issue を 1 件作成する。
 *
 * @param slug - 送出先の `owner/repo`
 * @param title - issue の題
 * @param body - issue の本文
 * @param labels - 付けるラベル
 * @returns 作成済み、確定した拒否、または結果不明
 */
function createIssue(slug: string, title: string, body: string, labels: readonly string[]) {
  const result = spawnSync(
    "gh",
    [
      "api",
      "--hostname",
      "github.com",
      "--method",
      "POST",
      "--include",
      "--input",
      "-",
      `repos/${slug}/issues`,
    ],
    {
      cwd: REPO_ROOT,
      encoding: "utf8",
      input: JSON.stringify({ title, body, labels }),
      env: { ...process.env, GH_HOST: "github.com", GH_PROMPT_DISABLED: "1" },
      stdio: ["pipe", "pipe", "ignore"],
      timeout: GITHUB_TIMEOUT_MS,
    },
  );
  return parseCreateResponse(result.stdout ?? "", slug);
}

/**
 * Claude CLI で読解する。呼べない・失敗した・時間切れなら `undefined`。
 *
 * @remarks
 * **リポジトリの外で走らせます。**中で走らせると `SessionEnd` のフックが発火して
 * **いま観測している窓が閉じられ**、1 つの作業が 2 窓に割れます。
 *
 * 問いは標準入力で渡します。引数に置くと、抜粋が同じ機械のプロセス一覧から読めます。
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
    const output = execFileSync("claude", SUMMARY_ARGS, {
      cwd: os.tmpdir(),
      encoding: "utf8",
      input: prompt,
      stdio: ["pipe", "pipe", "ignore"],
      timeout: SUMMARY_TIMEOUT_MS,
    });

    return parseSummary(output, candidates);
  } catch {
    return undefined;
  }
}

/**
 * コミット済みのスキルの名前を集める。
 * @returns スキルの名前。Git から読めなければ空
 */
function declaredSkills(): ReadonlySet<string> {
  try {
    const tracked = git(["ls-tree", "-r", "--name-only", "HEAD", "--", ".claude/skills"]);
    return new Set(
      Array.from(tracked.matchAll(/^\.claude\/skills\/([\w-]+)\/SKILL\.md$/gm), ([file]) =>
        path.basename(path.dirname(file)),
      ),
    );
  } catch {
    return new Set();
  }
}

/**
 * 観測窓に対応する Issue の送出内容を組み立てる。
 * @param candidate - 送出対象の窓と候補判定で取得済みの観測
 * @returns タイトル、本文、読解できなかった理由の分類と読解結果
 */
function prepareIssue({ window, measured }: SendCandidate) {
  const { observation: measuredValues, claudeEvents } = measured ?? readWindowObservation(window);
  const observation = {
    ...measuredValues,
    skills: declaredCalls(countEvents(claudeEvents).commands, declaredSkills()),
  };
  const noSummary = NO_SUMMARY || window.codex !== undefined;
  const candidates = noSummary ? [] : selectMaterial(claudeEvents);
  const summary =
    candidates.length === 0
      ? undefined
      : readWithModel(buildPrompt(observation, candidates), candidates);
  const gap = readingGap(summary, candidates.length > 0, noSummary);
  const title = issueTitle(window);
  const body = renderIssueBody(window, observation, summary, gap);
  return { title, body, gap, summary };
}

type SendCandidate = {
  readonly window: ClosedLoopWindow;
  readonly measured?: ReturnType<typeof readWindowObservation>;
};

type PlannedDelivery = SendCandidate & {
  readonly action: DeliveryAction;
};

/**
 * 送出可能な候補を表示する。GitHub との照合や送出状態の更新は行わない。
 * @param file - 共有索引のパス
 * @param slug - 表示する送出先
 * @param state - 共有索引の読み取り結果
 * @param pending - 表示する窓の候補
 * @throws 索引が破損していて候補を確定できない場合
 */
function previewDelivery(
  file: string,
  slug: string,
  state: IndexState,
  pending: readonly SendCandidate[],
): void {
  if (state.kind === "corrupt") throw new DeliveryError("index-corrupt");
  console.log(`送出先: ${slug} / ローカル未送出候補: ${pending.length} 件`);
  for (const candidate of pending) {
    if (hasAttempt(file, candidate.window.id)) continue;
    const { title, body, gap } = prepareIssue(candidate);
    console.log(`\n--- ${title}  [${gap}]`);
    console.log(body);
  }
}

/**
 * 起票前に試行印を作り、作成済みと確認できた Issue の番号を取得する。
 * @param file - 共有索引のパス
 * @param slug - 送出先の GitHub リポジトリ
 * @param candidate - 起票する閉じた窓と取得済みの観測
 * @returns 作成済みの Issue 番号
 * @throws 起票の準備に失敗したか、起票結果を確認できない場合
 */
function createWindowIssue(file: string, slug: string, candidate: SendCandidate): number {
  const { window } = candidate;
  const { title, body, summary } = atStage("prepare", () => prepareIssue(candidate));
  startAttempt(file, window.id);
  const created = atStage("create", () => createIssue(slug, title, body, issueLabels(summary)));
  if (created.kind === "rejected") {
    atStage("attempt-write", () => fs.rmSync(attemptPath(file, window.id)));
    throw new DeliveryError("create-rejected");
  }
  if (created.kind !== "created") throw new DeliveryError("create");
  return created.issue;
}

/**
 * 照合の結果に従って送出し、保存済みの窓だけ試行印を外す。
 * @param file - 共有索引のパス
 * @param slug - 送出先の GitHub リポジトリ
 * @param actions - 各窓の照合結果と送出方針
 * @param indexToSave - 更新する索引。破損からの復元分を保存済みの場合は null
 * @returns 保留や失敗なくすべて処理できた場合は真
 */
function sendPlannedWindows(
  file: string,
  slug: string,
  actions: readonly PlannedDelivery[],
  indexToSave: SentIndex | null,
): boolean {
  let index = indexToSave;
  let success = true;
  for (const candidate of actions) {
    const { window, action } = candidate;
    if (action.kind === "hold") {
      console.error(`送出は確認待ちです: ${window.id}`);
      success = false;
      continue;
    }
    try {
      const issue =
        action.kind === "recover" ? action.issue : createWindowIssue(file, slug, candidate);
      if (index !== null) {
        const next = withSent(index, { windowId: window.id, issue, sentAt: now() });
        writeIndex(file, next);
        index = next;
      }
      atStage("attempt-write", () => fs.rmSync(attemptPath(file, window.id), { force: true }));
      console.log(`  ${window.id} → #${issue}`);
    } catch (error) {
      recordFailure(file, stageOf(error));
      success = false;
    }
  }
  return success;
}

/**
 * 未送出の閉じた窓を issue として立て、索引に記録する。
 *
 * @param file - 送出済みインデックスのパス
 * @returns すべての窓を処理できれば真
 * @throws 一覧や索引を安全に照合できないなど、送出全体を止めるとき
 */
function deliver(file: string): boolean {
  const slug = atStage("location", () => toRepoSlug(git(["remote", "get-url", "origin"])));
  if (slug === null) throw new DeliveryError("location");
  const state = readIndex(file);
  const roots = atStage("location", workingTreeRoots);
  const { pending, exclusions } = pendingWindows(file, roots, state.index);
  if (pending.some(({ window }) => !isWindowId(window.id))) throw new DeliveryError("prepare");
  console.log(exclusions);

  if (DRY_RUN) {
    previewDelivery(file, slug, state, pending);
    return true;
  }

  if (pending.length === 0 && state.kind !== "corrupt") {
    console.log("送る窓はありません");
    return true;
  }

  if (state.kind === "corrupt") recordFailure(file, "index-corrupt");
  const matches = atStage("lookup", () => parseIssuePages(issuePages(slug)));
  const occupied = new Map(state.index.entries.map(({ issue, windowId }) => [issue, windowId]));
  const actions = pending.map((candidate): PlannedDelivery => {
    const { window } = candidate;
    const action = deliveryAction(
      window.id,
      matches,
      state.kind === "corrupt" || hasAttempt(file, window.id),
    );
    const owner = action.kind === "recover" ? occupied.get(action.issue) : undefined;
    if (owner !== undefined && owner !== window.id) {
      return { ...candidate, action: { kind: "hold" } };
    }
    return { ...candidate, action };
  });

  for (const { window, action } of actions) {
    if (action.kind === "hold") ensureAttempt(file, window.id);
  }

  if (state.kind === "corrupt") {
    const recovered = actions.reduce((index, { window, action }) => {
      if (action.kind !== "recover") return index;
      return withSent(index, { windowId: window.id, issue: action.issue, sentAt: now() });
    }, state.index);
    writeIndex(file, recovered);
    return sendPlannedWindows(file, slug, actions, null);
  }

  return sendPlannedWindows(file, slug, actions, state.index);
}

/**
 * ローカルの送出記録と同じ単位で現在時刻を得る。
 * @returns epoch 秒
 */
function now(): number {
  return Math.floor(Date.now() / 1000);
}

/**
 * 作業ツリーをまたいで候補を選び、窓 ID ごとにまとめる。
 * @param file - 試行印に対応する共有索引のパス
 * @param roots - 共有索引を使う作業ツリー
 * @param index - 利用できる送出索引
 * @returns 送出・照合の候補と、理由ごとの対象外件数
 */
function pendingWindows(file: string, roots: readonly string[], index: SentIndex) {
  const { pending, excluded } = selectSendWindows(
    collectWindows(roots, reader),
    index,
    readWindowObservation,
    ({ id }) => isWindowId(id) && hasAttempt(file, id),
  );
  const candidates = new Map<string, SendCandidate>(
    pending.map((candidate) => [candidate.window.id, candidate]),
  );
  const exclusions =
    `送出対象外: 送出済み ${excluded.sent} 件 / 開いている窓 ${excluded.open} 件` +
    ` / 段階打刻なし・失敗と中断は観測上0件 ${excluded.noStumble} 件` +
    ` / 段階打刻なし・観測不足 ${excluded.unmeasured} 件`;
  return { pending: [...candidates.values()], exclusions };
}

/**
 * 窓の試行印は索引と別に保つ。索引が壊れても不明な投稿結果を忘れないため。
 * @param file - 共有索引のパス
 * @param id - 打刻の窓 ID
 * @returns 試行印を置く場所
 */
function attemptPath(file: string, id: string): string {
  if (!isWindowId(id)) throw new DeliveryError("prepare");
  return path.join(`${file}.attempts`, id);
}

/**
 * 窓を自動で再投稿する前に確認が必要か調べる。
 * @param file - 共有索引のパス
 * @param id - 打刻の窓 ID
 * @returns 試行印が残っているなら真
 */
function hasAttempt(file: string, id: string): boolean {
  return fs.existsSync(attemptPath(file, id));
}

/**
 * Issue を作る前に、投稿結果が不明になり得ることを記録する。
 * @param file - 共有索引のパス
 * @param id - 打刻の窓 ID
 * @throws 新しい試行印を保存できないとき
 */
function startAttempt(file: string, id: string): void {
  atStage("attempt-write", () => {
    fs.mkdirSync(`${file}.attempts`, { recursive: true, mode: 0o700 });
    fs.writeFileSync(attemptPath(file, id), `${now()}\n`, { flag: "wx", mode: 0o600, flush: true });
  });
}

/**
 * 照合で確認できない窓を次回以降も保留する。
 * @param file - 共有索引のパス
 * @param id - 打刻の窓 ID
 */
function ensureAttempt(file: string, id: string): void {
  if (!hasAttempt(file, id)) startAttempt(file, id);
}

/**
 * 既知の失敗段階と時刻だけを保存する。
 * @param file - 共有索引のパス
 * @param stage - 外部出力を含まない診断分類
 */
function recordFailure(file: string, stage: FailureStage): void {
  try {
    replaceFile(`${file}.failure`, `${now()} ${stage}\n`);
  } catch {
    console.error("送出失敗の診断を保存できませんでした");
  }
  console.error(`送出失敗: ${stage}`);
}

/**
 * 共有の送出診断と作業ツリーごとの起動診断を時刻で揃える。
 * @param files - ローカル診断ファイルの候補
 * @returns 読めた中で直近の失敗
 */
function latestFailure(files: readonly string[]): DeliveryFailure | undefined {
  let latest: DeliveryFailure | undefined;
  for (const file of files) {
    try {
      const current = parseFailure(fs.readFileSync(file, "utf8"));
      if (current !== undefined && (latest === undefined || current.at > latest.at))
        latest = current;
    } catch {}
  }
  return latest;
}

/**
 * 通信や状態の変更をせずローカル診断を表示する。
 * @param file - 共有索引のパス
 */
function showStatus(file: string): void {
  const roots = atStage("location", workingTreeRoots);
  const failure = latestFailure([
    `${file}.failure`,
    ...roots.map((root) => path.join(root, LAUNCH_FAILURE)),
  ]);
  const failureText = failure === undefined ? "記録なし" : `${failure.stage} / epoch ${failure.at}`;
  console.log(`直近の送出失敗: ${failureText}`);
  try {
    const state = readIndex(file);
    const { pending, exclusions } = pendingWindows(file, roots, state.index);
    console.log(exclusions);
    const holds =
      state.kind === "corrupt"
        ? pending.length
        : pending.filter(({ window }) => hasAttempt(file, window.id)).length;
    if (state.kind === "corrupt") {
      console.log(`未送出: 不明（索引破損、照合が必要な候補: ${pending.length} 件）`);
    } else {
      console.log(
        `未送出候補: ${pending.length} 件（要確認: ${holds} 件 / 再試行候補: ${pending.length - holds} 件）`,
      );
    }
  } catch (error) {
    console.log(`未送出: 不明（${stageOf(error)}）`);
    process.exitCode = 1;
  }
}

/**
 * 送出済みインデックスを共有するプロセスを排他する。
 * @param directory - インデックスと同じ場所のロックディレクトリ
 * @param owner - 所有者の PID と実行ごとの識別子
 * @returns ロックを取得できた場合は true
 */
function makeLock(directory: string, owner: string): boolean {
  try {
    fs.mkdirSync(directory);
  } catch (error) {
    if (errorCode(error, "EEXIST")) return false;
    throw error;
  }
  const ownerPath = path.join(directory, "owner");
  try {
    fs.writeFileSync(ownerPath, owner, { flag: "wx", mode: 0o600 });
    return true;
  } catch (error) {
    fs.rmSync(ownerPath, { force: true });
    fs.rmdirSync(directory);
    throw error;
  }
}

/**
 * 旧版の所有者なしロック、または停止した所有者のロックを回収できるか確認する。
 * @param directory - 送出ロックのディレクトリ
 * @returns 古く、生存中の所有者を確認できない場合は真
 */
function staleLock(directory: string): boolean {
  if (Date.now() - fs.statSync(directory).mtimeMs < LOCK_STALE_MS) return false;
  let owner: string;
  try {
    owner = fs.readFileSync(path.join(directory, "owner"), "utf8");
  } catch (error) {
    if (errorCode(error, "ENOENT")) return true;
    throw error;
  }
  return owner === "" || ownerExited(owner);
}

/**
 * 所有者が既に終了したことを確認する。
 * @param owner - PID と実行ごとの識別子
 * @returns PID の不在が確かなら真
 */
function ownerExited(owner: string): boolean {
  const pid = Number(owner.split(":")[0]);
  if (!Number.isSafeInteger(pid) || pid < 1) return false;
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    return errorCode(error, "ESRCH");
  }
}

/**
 * 停止したロック回収者の印を引き継げるよう、所有者印ごと回収用ロックを取得する。
 * @param directory - ロックの回収を直列化する場所
 * @param owner - PID と実行ごとの識別子
 * @returns 回収用ロックを取得できれば真
 */
function enterReclamation(directory: string, owner: string): boolean {
  const prepared = fs.mkdtempSync(`${directory}.candidate-`);
  try {
    fs.writeFileSync(path.join(prepared, owner), "");
    const claim = () => {
      try {
        fs.renameSync(prepared, directory);
        return true;
      } catch (error) {
        if (errorCode(error, "EEXIST") || errorCode(error, "ENOTEMPTY")) return false;
        throw error;
      }
    };
    if (claim()) return true;
    try {
      const owners = fs.readdirSync(directory);
      const previous = owners[0];
      if (owners.length !== 1 || previous === undefined || !ownerExited(previous)) return false;
      fs.unlinkSync(path.join(directory, previous));
      return claim();
    } catch (error) {
      if (errorCode(error, "ENOENT")) return claim();
      throw error;
    }
  } finally {
    fs.rmSync(prepared, { recursive: true, force: true });
  }
}

/**
 * 他の回収者の印を残して、自分の回収用ロックだけを解放する。
 * @param directory - ロックの回収を直列化する場所
 * @param owner - 自分の所有者印
 */
function leaveReclamation(directory: string, owner: string): void {
  fs.unlinkSync(path.join(directory, owner));
  try {
    fs.rmdirSync(directory);
  } catch (error) {
    if (!errorCode(error, "ENOENT") && !errorCode(error, "ENOTEMPTY")) throw error;
  }
}

/**
 * 共有索引の送出ロックを、他の送出処理を待たずに取得する。
 * @param directory - 共有索引に隣接する送出ロックの場所
 * @param owner - PID と実行ごとの識別子
 * @returns 送出ロックを取得できれば真
 */
function acquireSendLock(directory: string, owner: string): boolean {
  const reclamation = `${directory}.reclaim`;
  if (!enterReclamation(reclamation, owner)) return false;
  try {
    if (makeLock(directory, owner)) return true;
    if (!staleLock(directory)) return false;
    fs.rmSync(path.join(directory, "owner"), { force: true });
    fs.rmdirSync(directory);
    return makeLock(directory, owner);
  } catch (error) {
    if (errorCode(error, "ENOENT")) return makeLock(directory, owner);
    throw error;
  } finally {
    leaveReclamation(reclamation, owner);
  }
}

/**
 * 送出済みインデックスのロックを管理して送出を起動する。
 */
function main(): void {
  const file = atStage("location", indexFile);
  if (STATUS) {
    showStatus(file);
    return;
  }
  if (DRY_RUN) {
    deliver(file);
    return;
  }
  atStage("index-write", () => fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 }));
  const lock = `${file}.lock`;
  const owner = `${process.pid}:${randomUUID()}`;
  if (!atStage("lock", () => acquireSendLock(lock, owner))) {
    console.log("送出は別の処理で実行中です");
    return;
  }
  try {
    if (!deliver(file)) process.exitCode = BACKGROUND ? 10 : 1;
  } catch (error) {
    recordFailure(file, stageOf(error));
    process.exitCode = BACKGROUND ? 10 : 1;
  } finally {
    const ownerPath = path.join(lock, "owner");
    atStage("lock", () => {
      if (fs.readFileSync(ownerPath, "utf8") === owner) {
        fs.unlinkSync(ownerPath);
        fs.rmdirSync(lock);
      }
    });
  }
}

/* istanbul ignore next -- CLI entry。起動経路は make closed-loop-send が実地で通す。 */
try {
  main();
} catch (error) {
  console.error(`送出失敗: ${stageOf(error)}`);
  process.exitCode = 1;
}
