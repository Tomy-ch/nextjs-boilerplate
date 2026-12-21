import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prepareBaselineMerge } from "./index";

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

describe("prepareBaselineMerge", { timeout: 30_000 }, () => {
  it("基準画像だけを base に合わせ、両親の変更とコミットを残す", () => {
    const ancestor = commit(originalPointer, { "shared.ts": "common" });
    const head = commit(headPointer, { "shared.ts": "common", "head.ts": "head" }, ancestor);
    const base = commit(basePointer, { "shared.ts": "common", "base.ts": "base" }, ancestor);
    git(["checkout", "--quiet", "--detach", head]);

    const merge = prepareBaselineMerge(repository, head, base);

    expect(merge).toBeDefined();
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

    expect(prepareBaselineMerge(repository, head, base)).toBeUndefined();
  });

  it("ポインターだけを変更した PR は維持する", () => {
    const ancestor = commit(originalPointer, {});
    const head = commit(headPointer, {}, ancestor);
    const base = commit(basePointer, {}, ancestor);

    expect(prepareBaselineMerge(repository, head, base)).toBeUndefined();
  });

  it("submodule 定義の変更を伴う PR は維持する", () => {
    const ancestor = commit(originalPointer, {});
    const head = commit(headPointer, { ".gitmodules": "" }, ancestor);
    const base = commit(basePointer, {}, ancestor);

    expect(prepareBaselineMerge(repository, head, base)).toBeUndefined();
  });

  it("base でポインターが削除された競合は維持する", () => {
    const ancestor = commit(originalPointer, {});
    const head = commit(headPointer, { "head.ts": "head" }, ancestor);
    const base = commit(undefined, {}, ancestor);

    expect(prepareBaselineMerge(repository, head, base)).toBeUndefined();
  });

  it("競合がなければマージしない", () => {
    const ancestor = commit(originalPointer, {});
    const head = commit(originalPointer, { "head.ts": "head" }, ancestor);
    const base = commit(basePointer, {}, ancestor);

    expect(prepareBaselineMerge(repository, head, base)).toBeUndefined();
  });
});
