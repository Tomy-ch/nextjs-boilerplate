import { execFile } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

import { describe, expect, it, onTestFinished } from "vitest";

import { collectWindows, type MarksReader, toWorktreePaths } from "./marks-store";

/** 作業ツリー → 窓 id → 打刻名 → 中身、を持つ作り物の読み手。 */
function readerOf(tree: Record<string, Record<string, Record<string, string>>>): MarksReader {
  return {
    listWindowIds: (root) => Object.keys(tree[root] ?? {}),
    readMark: (root, id, name) => tree[root]?.[id]?.[name] ?? null,
  };
}

const run = promisify(execFile);

function isolatedMarks() {
  const root = mkdtempSync(join(tmpdir(), "marks-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const scripts = join(root, ".agents/closed-loop");
  mkdirSync(scripts, { recursive: true });
  const script = join(scripts, "marks.sh");
  copyFileSync(join(import.meta.dirname, "../../.agents/closed-loop/marks.sh"), script);
  const loop = join(root, "tmp/closed-loop");
  const marks = join(loop, "marks");
  const { PATH } = process.env;
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: "test",
    PATH: [dirname(process.execPath), PATH].join(":"),
  };

  return {
    loop,
    direct: (name: string, ids: Record<string, string> = {}) =>
      run("sh", [script, name], { env: { ...env, ...ids } }),
    hook: (event: string, session: string) => {
      const payload = {
        session_id: session,
        hook_event_name: {
          "session-start": "SessionStart",
          "session-end": "SessionEnd",
          "pre-compact": "PreCompact",
        }[event],
        transcript_path: `/test/${session}.jsonl`,
        source: "startup",
        trigger: "manual",
      };
      const result = run("sh", [script, "--hook", event, "codex"], { env });
      result.child.stdin?.end(JSON.stringify(payload));
      return result;
    },
    windows: () =>
      collectWindows([root], {
        listWindowIds: () => readdirSync(marks),
        readMark: (_, id, name) => {
          const file = join(marks, id, name);
          return existsSync(file) ? readFileSync(file, "utf8") : null;
        },
      }),
  };
}

describe("toWorktreePaths", () => {
  // ----- 正常系 -----
  it("worktree の行だけを読む", () => {
    const stdout = [
      "worktree /a",
      "HEAD abc",
      "branch refs/heads/x",
      "",
      "worktree /b",
      "bare",
    ].join("\n");

    expect(toWorktreePaths(stdout)).toEqual(["/a", "/b"]);
  });

  // ----- 異常系 -----
  it("知らない行が増えても 0 件へ縮退しない", () => {
    expect(toWorktreePaths(["未知の行", "worktree /a", "もっと未知の行"].join("\n"))).toEqual([
      "/a",
    ]);
  });

  it("空の出力を空にする", () => {
    expect(toWorktreePaths("")).toEqual([]);
  });

  it("パスが空の行を落とす", () => {
    expect(toWorktreePaths("worktree   \nworktree /a")).toEqual(["/a"]);
  });
});

describe("collectWindows", () => {
  // ----- 正常系 -----
  it("明示した Codex の初回打刻を開始フックが引き継ぎ、本人の窓だけを照会できる", {
    timeout: 20000,
  }, async () => {
    const repo = isolatedMarks();
    const mixed = { CODEX_THREAD_ID: "a", CLAUDE_CODE_SESSION_ID: "b" };
    const codex = { ...mixed, CLOSED_LOOP_CODEX: "1" };
    await repo.direct("commitAt", codex);
    const [first] = repo.windows();
    expect(first?.codex).toMatchObject({ sessionId: "a", transcriptPath: "" });
    expect(first?.marks).toEqual({
      openedAt: [expect.any(Number)],
      commitAt: [expect.any(Number)],
    });
    await repo.hook("session-start", "a");
    await repo.direct("prOpenedAt", mixed);
    const windows = repo.windows();
    expect(windows).toHaveLength(2);
    expect(windows.find((w) => w.id === first?.id)).toMatchObject({
      codex: { sessionId: "a", transcriptPath: "/test/a.jsonl" },
      marks: first?.marks,
    });
    expect(windows.find((w) => w.id !== first?.id)).toMatchObject({
      claude: { sessionId: "b", transcriptPath: "" },
      marks: { openedAt: [expect.any(Number)], prOpenedAt: [expect.any(Number)] },
    });
    expect(existsSync(join(repo.loop, "current"))).toBe(false);
    expect((await repo.direct("--window", codex)).stdout).toBe(`${first?.id}\n`);
    expect((await repo.direct("--list", codex)).stdout).toMatch(/^openedAt \d+\ncommitAt \d+\n$/);
  });

  it("同じ作業ツリーの並行セッションと別ツリーの同一 ID を分けて打刻する", {
    timeout: 20000,
  }, async () => {
    const repo = isolatedMarks();
    const other = isolatedMarks();
    const a = { CODEX_THREAD_ID: "a" };
    const b = { CODEX_SESSION_ID: "b" };
    await Promise.all([
      repo.hook("session-start", "a"),
      repo.hook("session-start", "b"),
      other.hook("session-start", "a"),
    ]);
    const initial = repo.windows();
    await Promise.all([
      repo.direct("commitAt", a),
      repo.direct("planApprovedAt", { ...a, CODEX_SESSION_ID: "a" }),
      repo.direct("prOpenedAt", b),
      repo.direct("implStartedAt", { ...b, CODEX_THREAD_ID: "" }),
      other.direct("reviewStartedAt", a),
    ]);
    await other.direct("mergedAt", a);
    const epoch = [expect.any(Number)];
    const windows = repo.windows();
    expect(windows.map(({ id, codex }) => ({ id, codex }))).toEqual(
      initial.map(({ id, codex }) => ({ id, codex })),
    );
    expect(windows.find((w) => w.codex?.sessionId === "a")?.marks).toEqual({
      openedAt: epoch,
      commitAt: epoch,
      planApprovedAt: epoch,
    });
    expect(windows.find((w) => w.codex?.sessionId === "b")?.marks).toEqual({
      openedAt: epoch,
      implStartedAt: epoch,
      prOpenedAt: epoch,
    });
    expect(other.windows().map((w) => w.marks)).toEqual([
      { openedAt: epoch, reviewStartedAt: epoch, mergedAt: epoch },
    ]);
  });

  it("手動圧縮と並行したコミットは前後いずれかの窓に一度だけ入る", { timeout: 20000 }, async () => {
    const repo = isolatedMarks();
    const a = { CODEX_THREAD_ID: "a" };
    await repo.hook("session-start", "a");
    await Promise.all([repo.hook("pre-compact", "a"), repo.direct("commitAt", a)]);
    const windows = repo.windows();
    expect(windows.map((w) => w.codex?.sessionId)).toEqual(["a", "a"]);
    expect(windows.flatMap(({ marks: { commitAt } }) => commitAt ?? [])).toHaveLength(1);
    expect(windows.flatMap(({ marks: { closedAt } }) => closedAt ?? [])).toHaveLength(1);
    await repo.hook("session-end", "a");
    const closed = repo.windows();
    await repo.direct("closedAt", a);
    await repo.direct("commitAt", a);
    const after = repo.windows();
    expect(after).toHaveLength(3);
    expect(after).toEqual(expect.arrayContaining([...closed]));
    expect(after.find(({ marks: { closedAt } }) => !closedAt)).toMatchObject({
      codex: { sessionId: "a" },
      marks: { commitAt: [expect.any(Number)] },
    });
  });

  it("打刻を epoch の並びにする", () => {
    const windows = collectWindows(
      ["/a"],
      readerOf({ "/a": { "w2-x": { openedAt: "100\n", commitAt: "110\n120\n" } } }),
    );

    expect(windows).toEqual([{ id: "w2-x", marks: { openedAt: [100], commitAt: [110, 120] } }]);
  });

  it("作業ツリーを跨いで、開いた順に並べる", () => {
    const windows = collectWindows(
      ["/a", "/b"],
      readerOf({
        "/a": { "w2-x": { openedAt: "200" } },
        "/b": { "w1-y": { openedAt: "100" } },
      }),
    );

    expect(windows.map((window) => window.id)).toEqual(["w1-y", "w2-x"]);
  });

  it("知らない名前の打刻を読まない", () => {
    const windows = collectWindows(
      ["/a"],
      readerOf({ "/a": { "w1-x": { openedAt: "1", openedat: "2", 誤字: "3" } } }),
    );

    expect(windows[0]?.marks).toEqual({ openedAt: [1] });
  });

  it("Codex の記録の有無で作業窓のクライアントを取り違えない", () => {
    const windows = collectWindows(
      ["/repo"],
      readerOf({
        "/repo": {
          "w1-a": { codex: "session-a\n/codex/sessions/a.jsonl\n" },
          "w2-b": { codex: "session-b\n" },
          "w3-c": { codex: "" },
          "w4-d": { codex: "session-d" },
        },
      }),
    );

    expect(windows.map((entry) => entry.codex)).toEqual([
      { sessionId: "session-a", transcriptPath: "/codex/sessions/a.jsonl", root: "/repo" },
      { sessionId: "session-b", transcriptPath: "", root: "/repo" },
      { sessionId: "", transcriptPath: "", root: "/repo" },
      { sessionId: "session-d", transcriptPath: "", root: "/repo" },
    ]);
  });

  it("Claude の記録に窓ごとのセッションと worktree を付ける", () => {
    const windows = collectWindows(
      ["/a", "/b"],
      readerOf({
        "/a": {
          "w1-a": { claude: "first\n/log/one.jsonl\n" },
          "w1-b": { claude: "second\n/log/two.jsonl\n" },
          "w1-old": {},
        },
        "/b": { "w1-c": { claude: "third\n/log/three.jsonl\n" } },
      }),
    );

    expect(windows.map((window) => window.claude)).toEqual([
      { sessionId: "first", transcriptPath: "/log/one.jsonl", root: "/a" },
      { sessionId: "second", transcriptPath: "/log/two.jsonl", root: "/a" },
      { sessionId: "third", transcriptPath: "/log/three.jsonl", root: "/b" },
      undefined,
    ]);
  });

  // ----- 異常系 -----
  it("別の窓へのポインタをフックでも直接打刻でも辿らない", { timeout: 20000 }, async () => {
    const repo = isolatedMarks();
    await repo.hook("session-start", "b");
    const before = repo.windows();
    writeFileSync(
      join(repo.loop, "current.codex.a"),
      readFileSync(join(repo.loop, "current.codex.b")),
    );
    const a = { CODEX_THREAD_ID: "a" };
    await repo.direct("commitAt", a);
    await repo.hook("session-start", "a");
    await repo.hook("pre-compact", "a");
    await repo.hook("session-end", "a");
    expect((await repo.direct("--list", a)).stdout).toBe("");
    expect((await repo.direct("--window", a)).stdout).toBe("");
    expect(repo.windows()).toEqual(before);
    expect(readFileSync(join(repo.loop, "unattributed.log"), "utf8")).toMatch(
      /^\d+ commitAt invalid-pointer\n$/,
    );
  });

  it("ロックが取れなくても別の窓へ打刻しない", { timeout: 20000 }, async () => {
    const repo = isolatedMarks();
    await repo.hook("session-start", "a");
    await repo.hook("session-start", "b");
    await repo.direct("commitAt");
    const before = repo.windows();
    expect(before).toHaveLength(3);
    const slot = join(repo.loop, ".rotate.codex.a.slot");
    rmSync(slot, { recursive: true });
    mkdirSync(join(slot, `held.${Math.floor(Date.now() / 1000)}.1-other`), { recursive: true });
    await repo.direct("commitAt", { CODEX_SESSION_ID: "a" });
    expect(repo.windows()).toEqual(before);
    expect(readFileSync(join(repo.loop, "unattributed.log"), "utf8")).toMatch(
      /^\d+ commitAt lock-timeout\n$/,
    );
  });

  it("帰属不明の Codex 打刻は共通窓にも既知の窓にも入れず理由だけを残す", {
    timeout: 20000,
  }, async () => {
    const repo = isolatedMarks();
    await repo.hook("session-start", "a");
    await repo.direct("commitAt");
    const before = repo.windows();
    expect(before).toHaveLength(2);
    expect(before.find((w) => !w.codex)?.marks).toEqual({
      openedAt: [expect.any(Number)],
      commitAt: [expect.any(Number)],
    });
    expect((await repo.direct("--window", { CLOSED_LOOP_CODEX: "1" })).stdout).toBe("");
    expect((await repo.direct("--list", { CODEX_SESSION_ID: "../bad" })).stdout).toBe("");
    await repo.direct("commitAt", { CLOSED_LOOP_CODEX: "1" });
    await repo.direct("prOpenedAt", { CODEX_TOOL_CALL_ID: "tool" });
    await repo.direct("planApprovedAt", { CODEX_THREAD_ID: "" });
    await repo.direct("commitAt", { CODEX_SESSION_ID: "../bad" });
    await repo.direct("commitAt", { CODEX_THREAD_ID: "a", CODEX_SESSION_ID: "b" });
    expect(repo.windows()).toEqual(before);
    expect(readFileSync(join(repo.loop, "unattributed.log"), "utf8").trimEnd().split("\n")).toEqual(
      [
        expect.stringMatching(/^\d+ commitAt missing-id$/),
        expect.stringMatching(/^\d+ prOpenedAt missing-id$/),
        expect.stringMatching(/^\d+ planApprovedAt missing-id$/),
        expect.stringMatching(/^\d+ commitAt invalid-id$/),
        expect.stringMatching(/^\d+ commitAt conflicting-ids$/),
      ],
    );
  });

  it("数として読めない行を落とす", () => {
    const windows = collectWindows(
      ["/a"],
      readerOf({ "/a": { "w1-x": { openedAt: "abc\n\n100" } } }),
    );

    expect(windows[0]?.marks).toEqual({ openedAt: [100] });
  });

  it("1 行も読めない打刻は無かったことにする", () => {
    const windows = collectWindows(["/a"], readerOf({ "/a": { "w1-x": { openedAt: "\n \n" } } }));

    expect(windows[0]?.marks).toEqual({});
  });

  it("窓が 1 つも無い作業ツリーを空にする", () => {
    expect(collectWindows(["/a", "/b"], readerOf({}))).toEqual([]);
  });
});
