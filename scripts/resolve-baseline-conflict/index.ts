import { type ExecFileSyncOptions, execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASELINE = "baseline/images";
const MERGE_SUBJECT = "CI: 基準画像ポインターの競合を解消する";
const SHA = /^[a-f0-9]{40}$/;
const WORK_BRANCH = /^(?:feature|bugfix)\/[\w./-]+$/;
const E2E_LABEL = "run-e2e";
const SYNC_LABEL = "sync-before-merge";

type MergePlan = { kind: "current" } | { kind: "clean" } | { kind: "baseline"; commit: string };
type BranchUpdate = Exclude<MergePlan, { kind: "current" }>;

type PullRequest = {
  number: number;
  state: string;
  draft: boolean;
  head: { ref: string; sha: string; repo: { full_name: string } | null };
  base: { ref: string; sha: string };
  labels: { name: string }[];
};

/**
 * Git の終了失敗を呼び出し元に伝え、成功時の標準出力を返す。
 * @param cwd - コマンドを実行するディレクトリ。
 * @param args - Git に渡す引数。
 * @param env - Git プロセスの環境変数。
 * @returns 末尾の空白を除いた標準出力。
 * @throws Git が失敗した場合。
 */
function git(cwd: string, args: string[], env = process.env): string {
  return execFileSync("git", args, { cwd, env, encoding: "utf8" }).trimEnd();
}

/**
 * 基準画像ポインター以外に競合がないことを確かめる。
 * @param output - merge-tree の NUL 区切り出力。
 * @returns マージツリーと base のポインター。想定した形式や競合と異なる場合は `undefined`。
 */
function onlyBaselineConflict(output: string): { tree: string; pointer: string } | undefined {
  const fields = output.split("\0");
  const tree = fields.shift() ?? "";
  const [ancestor, head, base, separator] = fields.splice(0, 4);
  const pointer = base?.match(/^160000 ([a-f0-9]{40}) 3\tbaseline\/images$/)?.[1];
  if (
    !SHA.test(tree) ||
    !ancestor?.match(/^160000 [a-f0-9]{40} 1\tbaseline\/images$/) ||
    !head?.match(/^160000 [a-f0-9]{40} 2\tbaseline\/images$/) ||
    !pointer ||
    separator !== ""
  ) {
    return undefined;
  }

  // NUL 区切りの通知も照合する。複数パスにまたがる競合は、未マージの index
  // エントリだけでは見落とすことがある。
  const [count, path, kind, , secondCount, secondPath, secondKind, , end] = fields;
  if (
    fields.length !== 9 ||
    count !== "1" ||
    path !== BASELINE ||
    kind !== "CONFLICT (submodule not initialized)" ||
    secondCount !== "1" ||
    secondPath !== BASELINE ||
    secondKind !== "CONFLICT (contents)" ||
    end !== ""
  ) {
    return undefined;
  }

  return { tree, pointer };
}

/**
 * PR の head へ指定の base を取り込めるか確認する。
 * @param cwd - superproject の Git コマンドを実行するディレクトリ。
 * @param head - PR の head のコミット ID。
 * @param base - 取り込む base のコミット ID。
 * @param queued - ラベルで通常の base 取り込みも要求されたか。
 * @returns 取り込み済み、通常マージ、または一時 index で作った画像競合解消コミット。対象外なら `undefined`。
 */
export function preparePullRequestMerge(
  cwd: string,
  head: string,
  base: string,
  queued: boolean,
): MergePlan | undefined {
  if (!SHA.test(head) || !SHA.test(base)) {
    throw new Error("base と head は完全なコミット ID が必要です");
  }

  const ancestor = git(cwd, ["merge-base", "--all", head, base]);
  if (!SHA.test(ancestor)) return undefined;
  if (ancestor === base) return queued ? { kind: "current" } : undefined;

  const merge = spawnSync(
    "git",
    [
      "-c",
      "advice.submoduleMergeConflict=false",
      "merge-tree",
      "--write-tree",
      "-z",
      "--messages",
      head,
      base,
    ],
    { cwd, encoding: "utf8" },
  );
  if (merge.status === 0) return queued ? { kind: "clean" } : undefined;
  if (merge.status !== 1) throw new Error("Git がマージ結果を計算できませんでした");
  const resolution = onlyBaselineConflict(merge.stdout);
  if (!resolution) return undefined;
  if (
    git(cwd, ["diff", "--name-only", ancestor, head, "--", ".", `:(exclude)${BASELINE}`]) === "" ||
    git(cwd, ["diff", "--name-only", ancestor, head, "--", ".gitmodules"]) !== "" ||
    git(cwd, ["diff", "--name-only", ancestor, base, "--", ".gitmodules"]) !== ""
  )
    return undefined;

  const temporary = mkdtempSync(join(tmpdir(), "baseline-merge-"));
  try {
    const env = { ...process.env, GIT_INDEX_FILE: join(temporary, "index") };
    git(cwd, ["read-tree", resolution.tree], env);
    git(
      cwd,
      ["update-index", "--add", "--cacheinfo", `160000,${resolution.pointer},${BASELINE}`],
      env,
    );
    const tree = git(cwd, ["write-tree"], env);
    const commit = git(
      cwd,
      ["commit-tree", tree, "-p", head, "-p", base, "-m", MERGE_SUBJECT],
      env,
    );
    return { kind: "baseline", commit };
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

/**
 * GitHub API の JSON 応答を読む。
 * @typeParam T - 呼び出し元で期待する応答の型。
 * @param path - リポジトリ内の API パス。
 * @param args - gh api に追加で渡す引数。
 * @returns API の応答。
 * @throws API リクエストや JSON 解析が失敗した場合。
 */
function api<T>(path: string, ...args: string[]): T {
  return JSON.parse(execFileSync("gh", ["api", path, ...args], { encoding: "utf8" })) as T;
}

/**
 * PR が自動更新の対象か判定する。
 * @param pr - 比較対象の PR。
 * @param repository - head と base を持つリポジトリ。
 * @param base - この実行が対象とする base ブランチ。
 * @returns 同じリポジトリの作業ブランチから対象 base に向かう非ドラフトの PR なら `true`。
 */
function eligible(pr: PullRequest, repository: string, base: string): boolean {
  return (
    pr.state === "open" &&
    !pr.draft &&
    pr.head.repo?.full_name === repository &&
    WORK_BRANCH.test(pr.head.ref) &&
    pr.base.ref === base &&
    pr.head.ref !== base
  );
}

/**
 * 取得済みの参照に頼らず、リモートのブランチ先端を照会する。
 * @param branch - リモートのブランチ名。
 * @returns ブランチ先端のコミット ID。ブランチがなければ空文字列。
 */
function remoteHead(branch: string): string {
  const [head = ""] = git(process.cwd(), [
    "ls-remote",
    "--refs",
    "origin",
    `refs/heads/${branch}`,
  ]).split("\t");
  return head;
}

/**
 * ブランチ先端を取り込み、競合判定に使うオブジェクトを揃える。
 * @param branch - 取り込むリモートのブランチ名。
 * @returns 取得したコミット ID。
 */
function fetchHead(branch: string): string {
  const cwd = process.cwd();
  git(cwd, ["fetch", "--no-tags", "--no-recurse-submodules", "origin", `refs/heads/${branch}`]);
  return git(cwd, ["rev-parse", "FETCH_HEAD"]);
}

/**
 * PR がラベルで base の自動取り込みを要求しているか判定する。
 * @param pr - ラベルを確認する PR。
 * @returns 自動取り込みラベルがあれば `true`。
 */
function requestedSync(pr: PullRequest): boolean {
  return pr.labels.some(({ name }) => name === SYNC_LABEL);
}

/**
 * 更新可能な作業ブランチについて現在の head のマージを判定する。
 * @param pr - 一覧取得時点の PR。
 * @param repository - 対象の GitHub リポジトリ。
 * @param base - マージ先のコミット ID。
 * @returns 現在の head のマージ判定。保護、更新、対象外などで処理できない場合は `undefined`。
 */
function inspectPullRequest(
  pr: PullRequest,
  repository: string,
  base: string,
): MergePlan | undefined {
  const rules = api<{ type: string }[]>(
    `repos/${repository}/rules/branches/${encodeURIComponent(pr.head.ref)}`,
  );
  if (
    rules.some(({ type }) => ["pull_request", "update", "required_linear_history"].includes(type))
  ) {
    return undefined;
  }
  if (fetchHead(pr.head.ref) !== pr.head.sha) return undefined;
  return preparePullRequestMerge(process.cwd(), pr.head.sha, base, requestedSync(pr));
}

/**
 * 再確認した head に base のマージを反映する。
 * @param pr - 一覧取得時点の PR。
 * @param repository - 対象の GitHub リポジトリ。
 * @param branch - base ブランチ名。
 * @param base - 判定に使った base のコミット ID。
 * @param update - 通常の取り込み、または画像競合を解消したコミット。
 * @throws Git や GitHub API の操作が失敗した場合。
 */
function updatePullRequest(
  pr: PullRequest,
  repository: string,
  branch: string,
  base: string,
  update: BranchUpdate,
): void {
  const path = `repos/${repository}/pulls/${pr.number}`;
  const current = api<PullRequest>(path);
  if (
    !eligible(current, repository, branch) ||
    current.head.ref !== pr.head.ref ||
    current.head.sha !== pr.head.sha ||
    requestedSync(current) !== requestedSync(pr) ||
    current.base.sha !== base ||
    remoteHead(branch) !== base ||
    remoteHead(pr.head.ref) !== pr.head.sha
  )
    return;

  if (update.kind === "clean") {
    api(`${path}/update-branch`, "--method", "PUT", "-f", `expected_head_sha=${pr.head.sha}`);
    console.log(`PR #${pr.number}: base の取り込みを GitHub に依頼しました`);
    return;
  }
  const { commit } = update;
  const addLabel = !current.labels.some(({ name }) => name === E2E_LABEL);
  const labelsPath = `repos/${repository}/issues/${pr.number}/labels`;
  const { LABEL_TOKEN: labelToken } = process.env;
  const labelOptions: ExecFileSyncOptions = {
    env: { ...process.env, GH_TOKEN: labelToken },
    stdio: ["ignore", "ignore", "inherit"],
  };
  if (addLabel) {
    execFileSync(
      "gh",
      ["api", labelsPath, "--method", "POST", "-f", `labels[]=${E2E_LABEL}`],
      labelOptions,
    );
  }
  try {
    if (remoteHead(branch) !== base || remoteHead(pr.head.ref) !== pr.head.sha) {
      throw new Error("比較を準備している間に base または head が更新されました");
    }
    git(process.cwd(), [
      "-c",
      "core.hooksPath=/dev/null",
      "push",
      "--no-recurse-submodules",
      "origin",
      `${commit}:refs/heads/${pr.head.ref}`,
    ]);
  } catch (error) {
    if (addLabel && remoteHead(pr.head.ref) !== commit) {
      execFileSync("gh", ["api", `${labelsPath}/${E2E_LABEL}`, "--method", "DELETE"], labelOptions);
    }
    throw error;
  }
  console.log(`PR #${pr.number}: 基準画像ポインターを base に合わせました`);
}

/**
 * 最新の base を含む待機 PR がなければ、取り込める待機 PR から先頭の1件を選ぶ。
 * @param candidates - 対象 base に向かう更新候補。
 * @param inspect - 各 PR の競合と取り込み状況を判定する関数。
 * @returns 更新する PR と処理。既に取り込み済みの待機 PR があるか、更新可能な PR がない場合は `undefined`。
 */
export function selectQueuedUpdate(
  candidates: PullRequest[],
  inspect: (pr: PullRequest) => MergePlan | undefined,
): { pr: PullRequest; plan: BranchUpdate } | undefined {
  const queued = candidates
    .filter(requestedSync)
    .sort((first, second) => first.number - second.number);
  let next: { pr: PullRequest; plan: BranchUpdate } | undefined;
  for (const pr of queued) {
    const plan = inspect(pr);
    if (plan?.kind === "current") return undefined;
    if (plan && !next) next = { pr, plan };
  }
  return next;
}

/**
 * 起動時の base を対象とする PR を順に処理し、失敗を終了コードに反映する。
 */
function main(): void {
  const {
    GITHUB_REPOSITORY: repository,
    GITHUB_REF_NAME: branch,
    GITHUB_SHA: expectedBase,
    GITHUB_EVENT_NAME: event,
    LABEL_TOKEN: labelToken,
  } = process.env;
  if (!repository || !branch || !expectedBase || !labelToken) {
    throw new Error("実行対象のリポジトリ、base、ラベルの設定に必要なトークンが必要です");
  }
  const base = fetchHead(branch);
  if (base !== expectedBase) {
    console.log("起動後に base が更新されたため、この実行はスキップします");
    return;
  }
  const pages = api<PullRequest[][]>(
    `repos/${repository}/pulls`,
    "--method",
    "GET",
    "--paginate",
    "--slurp",
    "-f",
    "state=open",
    "-F",
    "per_page=100",
  );
  const open = pages.flat().filter((pr) => pr.head.repo?.full_name === repository);
  const candidates = open.filter(
    (pr) =>
      eligible(pr, repository, branch) &&
      !open.some((other) => other.number !== pr.number && other.head.ref === pr.head.ref),
  );
  let failures = 0;
  /**
   * PR ごとの判定失敗を記録して残りの候補を調べられるようにする。
   * @param pr - 判定対象の PR。
   * @returns マージ判定。判定できない場合は `undefined`。
   */
  const inspect = (pr: PullRequest) => {
    try {
      const plan = inspectPullRequest(pr, repository, base);
      if (plan?.kind === "current") {
        console.log(
          `PR #${pr.number}: 最新の base を取り込み済みです。処理が終わるまで次の更新を待ちます`,
        );
      } else if (!plan && requestedSync(pr)) {
        console.log(`PR #${pr.number}: 自動更新の条件を満たしていないため保留します`);
      }
      return plan;
    } catch (error) {
      failures++;
      console.error(`PR #${pr.number}: ${error instanceof Error ? error.message : String(error)}`);
      return undefined;
    }
  };
  /**
   * 取り込みの失敗を対象 PR とともに記録する。
   * @param pr - 更新対象の PR。
   * @param plan - 反映するマージ判定。
   */
  const update = (pr: PullRequest, plan: BranchUpdate) => {
    try {
      updatePullRequest(pr, repository, branch, base, plan);
    } catch (error) {
      failures++;
      console.error(`PR #${pr.number}: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const next = selectQueuedUpdate(candidates, inspect);
  if (next) update(next.pr, next.plan);

  if (event !== "schedule") {
    for (const pr of candidates.filter((candidate) => !requestedSync(candidate))) {
      const plan = inspect(pr);
      if (plan?.kind === "baseline") update(pr, plan);
    }
  }
  if (failures > 0) process.exitCode = 1;
}

if (import.meta.main) main();
