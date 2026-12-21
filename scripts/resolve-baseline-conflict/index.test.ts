import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { preparePullRequestMerge, selectQueuedUpdate } from "./index";

const originalPointer = "1".repeat(40);
const headPointer = "2".repeat(40);
const basePointer = "3".repeat(40);
let repository: string;

function git(args: string[], input?: string): string {
  return execFileSync("git", args, { cwd: repository, input, encoding: "utf8" }).trimEnd();
}

function commit(
  pointer: string | undefined,
  files: Record<string, string>,
  parent?: string,
): string {
  const entries = Object.entries(files).map(([name, content]) => {
    const blob = git(["hash-object", "-w", "--stdin"], content);
    return `100644 blob ${blob}\t${name}\n`;
  });
  if (pointer) {
    const baseline = git(["mktree", "--missing"], `160000 commit ${pointer}\timages\n`);
    entries.push(`040000 tree ${baseline}\tbaseline\n`);
  }
  const tree = git(["mktree"], entries.join(""));
  return git(["commit-tree", tree, ...(parent ? ["-p", parent] : []), "-m", "fixture"]);
}

describe("preparePullRequestMerge", { timeout: 30_000 }, () => {
  beforeEach(() => {
    const localGitVariables = execFileSync("git", ["rev-parse", "--local-env-vars"], {
      encoding: "utf8",
    })
      .trim()
      .split("\n");
    for (const name of localGitVariables) vi.stubEnv(name, undefined);
    repository = mkdtempSync(join(tmpdir(), "resolve-baseline-conflict-test-"));
    git(["init", "--quiet", "--object-format=sha1"]);
    git(["config", "user.name", "Test"]);
    git(["config", "user.email", "test@example.com"]);
  });

  afterEach(() => {
    rmSync(repository, { recursive: true, force: true });
    vi.unstubAllEnvs();
  });

  it("基準画像だけを base に合わせ、両親の変更とコミットを残す", () => {
    const ancestor = commit(originalPointer, { "shared.ts": "common" });
    const head = commit(headPointer, { "shared.ts": "common", "head.ts": "head" }, ancestor);
    const base = commit(basePointer, { "shared.ts": "common", "base.ts": "base" }, ancestor);
    git(["checkout", "--quiet", "--detach", head]);

    const result = preparePullRequestMerge(repository, head, base, false);
    expect(result?.kind).toBe("baseline");
    const merge = result?.kind === "baseline" ? result.commit : undefined;
    expect(git(["rev-list", "--parents", "-n", "1", String(merge)])).toBe(
      `${merge} ${head} ${base}`,
    );
    expect(git(["ls-tree", String(merge), "--", "baseline/images"])).toBe(
      `160000 commit ${basePointer}\tbaseline/images`,
    );
    expect(git(["show", `${merge}:head.ts`])).toBe("head");
    expect(git(["show", `${merge}:base.ts`])).toBe("base");
    expect(git(["status", "--porcelain"])).toBe("");
    expect(git(["rev-parse", "HEAD"])).toBe(head);
  });

  it("ソースにも競合があれば解消しない", () => {
    const ancestor = commit(originalPointer, { "shared.ts": "common" });
    const head = commit(headPointer, { "shared.ts": "head" }, ancestor);
    const base = commit(basePointer, { "shared.ts": "base" }, ancestor);

    expect(preparePullRequestMerge(repository, head, base, false)).toBeUndefined();
    expect(preparePullRequestMerge(repository, head, base, true)).toBeUndefined();
  });

  it("ポインターだけを変更した PR は維持する", () => {
    const ancestor = commit(originalPointer, {});
    const head = commit(headPointer, {}, ancestor);
    const base = commit(basePointer, {}, ancestor);

    expect(preparePullRequestMerge(repository, head, base, false)).toBeUndefined();
  });

  it("submodule 定義の変更を伴う PR は維持する", () => {
    const ancestor = commit(originalPointer, {});
    const head = commit(headPointer, { ".gitmodules": "" }, ancestor);
    const base = commit(basePointer, {}, ancestor);

    expect(preparePullRequestMerge(repository, head, base, false)).toBeUndefined();
  });

  it("base でポインターが削除された競合は維持する", () => {
    const ancestor = commit(originalPointer, {});
    const head = commit(headPointer, { "head.ts": "head" }, ancestor);
    const base = commit(undefined, {}, ancestor);

    expect(preparePullRequestMerge(repository, head, base, false)).toBeUndefined();
  });

  it("競合がなければマージしない", () => {
    const ancestor = commit(originalPointer, {});
    const head = commit(originalPointer, { "head.ts": "head" }, ancestor);
    const base = commit(basePointer, {}, ancestor);

    expect(preparePullRequestMerge(repository, head, base, false)).toBeUndefined();
  });

  it("取り込み要求があり競合がなければ通常の更新を選ぶ", () => {
    const ancestor = commit(originalPointer, {});
    const head = commit(originalPointer, { "head.ts": "head" }, ancestor);
    const base = commit(basePointer, {}, ancestor);

    expect(preparePullRequestMerge(repository, head, base, true)).toEqual({ kind: "clean" });
  });

  it("取り込み要求があり head が最新の base を含めば次の更新を待つ", () => {
    const base = commit(originalPointer, {});
    const head = commit(originalPointer, { "head.ts": "head" }, base);

    expect(preparePullRequestMerge(repository, head, base, true)).toEqual({ kind: "current" });
    expect(preparePullRequestMerge(repository, head, base, false)).toBeUndefined();
  });
});

function pullRequest(number: number, queued = true) {
  return {
    number,
    state: "open",
    draft: false,
    head: { ref: `feature/change-${number}`, sha: "head", repo: { full_name: "example/repo" } },
    base: { ref: "release/v0.9.0", sha: "base" },
    labels: queued ? [{ name: "sync-before-merge" }] : [],
  };
}

describe("selectQueuedUpdate", () => {
  it("保留中とラベルのない PR を外し、更新できる最初の1件を選ぶ", () => {
    const first = pullRequest(9);
    const candidates = [pullRequest(12), pullRequest(2, false), first, pullRequest(5)];
    const inspect = vi.fn((pr: { number: number }) =>
      pr.number === 5 ? undefined : { kind: "clean" as const },
    );

    expect(selectQueuedUpdate(candidates, inspect)).toEqual({ pr: first, plan: { kind: "clean" } });
    expect(inspect.mock.calls.map(([pr]) => pr.number)).toEqual([5, 9, 12]);
  });

  it("番号が後でも最新の base を含む待機 PR があれば別の更新を始めない", () => {
    const candidates = [pullRequest(5), pullRequest(9)];

    expect(
      selectQueuedUpdate(candidates, (pr) => ({ kind: pr.number === 9 ? "current" : "clean" })),
    ).toBeUndefined();
  });

  it("自動更新対象がすべて保留なら更新しない", () => {
    expect(selectQueuedUpdate([pullRequest(5), pullRequest(9)], () => undefined)).toBeUndefined();
  });
});
