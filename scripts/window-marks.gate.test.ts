import { execFile } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

import { describe, expect, it, onTestFinished, vi } from "vitest";

const run = promisify(execFile);

vi.setConfig({ testTimeout: 15_000 });

type Client = "claude" | "codex";

/**
 * クライアントのフックを独立した作業ツリーで実行する。
 *
 * @param client - フックを登録するクライアント。
 * @returns フックの呼び出しと、その作業ツリーの打刻を読む入口。
 */
function windowHooks(client: Client) {
  const root = mkdtempSync(join(tmpdir(), "window-marks-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, ".agents/closed-loop");
  mkdirSync(dir, { recursive: true });
  const script = join(dir, "marks.sh");
  copyFileSync(join(import.meta.dirname, "../.agents/closed-loop/marks.sh"), script);
  const state = join(root, "tmp/closed-loop");
  const marks = join(state, "marks");
  const clientArgs = client === "codex" ? ["codex"] : [];

  /**
   * 設定されているクライアント引数で、フックへ合成ペイロードを渡す。
   *
   * @param event - marks.sh のフック名。
   * @param payload - 入力項目、または壊れた入力を再現する文字列。
   * @param sessionId - 有効なペイロードに補う既定のセッション ID。
   */
  async function hook(event: string, payload: object | string, sessionId = "a") {
    const result = run("sh", [script, "--hook", event, ...clientArgs], {
      env: { NODE_ENV: "test", PATH: [dirname(process.execPath), process.env["PATH"]].join(":") },
    });
    result.child.stdin?.end(
      typeof payload === "string"
        ? payload
        : JSON.stringify({ session_id: sessionId, cwd: root, ...payload }),
    );
    await result;
  }

  function mark(id: string, name: string) {
    const file = join(marks, id, name);
    return existsSync(file) ? readFileSync(file, "utf8") : null;
  }

  function windows() {
    return readdirSync(marks).map((id) => ({
      id,
      openedAt: mark(id, "openedAt"),
      closedAt: mark(id, "closedAt"),
    }));
  }

  return {
    hook,
    windows,
    marks,
    current: (sessionId = "a") =>
      readFileSync(join(state, `current.${client}.${sessionId}`), "utf8").trim(),
    start: (source: string, sessionId?: string) =>
      hook("session-start", { hook_event_name: "SessionStart", source }, sessionId),
    compact: (trigger: string) => hook("pre-compact", { hook_event_name: "PreCompact", trigger }),
    end: () => hook("session-end", { hook_event_name: "SessionEnd", reason: "prompt_input_exit" }),
  };
}

const epoch = expect.stringMatching(/^\d+\n$/);

describe.each(["claude", "codex"] as const)("%s の作業窓", (client) => {
  // ----- 正常系 -----
  it.each(["startup", "resume"])("終了後の %s で次の窓を開いてから作業を待つ", async (source) => {
    const { start, end, windows } = windowHooks(client);
    await start("startup");
    const first = windows();
    expect(first).toEqual([{ id: expect.any(String), openedAt: epoch, closedAt: null }]);
    await end();
    const closed = windows();
    expect(closed).toEqual([{ ...first[0], closedAt: epoch }]);

    await start(source);
    const reopened = windows();
    expect(reopened).toHaveLength(2);
    expect(reopened).toContainEqual(closed[0]);
    const next = reopened.find(({ id }) => id !== closed[0]?.id);
    expect(next).toEqual({ id: expect.any(String), openedAt: epoch, closedAt: null });
    await end();
    expect(windows()).toContainEqual({ ...next, closedAt: epoch });
  });

  it("終了後に startup と resume が重なっても新しい窓は一つだけ開く", async () => {
    const { start, end, windows } = windowHooks(client);
    await start("startup");
    await end();
    const closed = windows();
    await Promise.all([start("startup"), start("resume")]);
    const reopened = windows();
    expect(reopened).toHaveLength(2);
    expect(reopened).toContainEqual(closed[0]);
    expect(reopened).toContainEqual({ id: expect.any(String), openedAt: epoch, closedAt: null });
  });

  it("継続中の startup と resume と自動圧縮では開いた窓の打刻を保つ", async () => {
    const { start, compact, windows, marks } = windowHooks(client);
    await start("startup");
    for (const { id } of windows()) writeFileSync(join(marks, id, "openedAt"), "1\n");
    const first = windows();
    await start("startup");
    expect(windows()).toEqual(first);
    await start("resume");
    expect(windows()).toEqual(first);
    await compact("auto");
    expect(windows()).toEqual(first);
    await start("compact");
    expect(windows()).toEqual(first);
  });

  it.each(["clear", "manual"])("%s で一度だけ窓を切り替える", async (action) => {
    const { start, compact, windows } = windowHooks(client);
    await start("startup");
    const first = windows();
    if (action === "clear") await start("clear");
    else await compact("manual");

    const rotated = windows();
    expect(rotated).toHaveLength(2);
    expect(rotated).toContainEqual({ ...first[0], closedAt: epoch });
    expect(rotated).toContainEqual({ id: expect.any(String), openedAt: epoch, closedAt: null });
    if (action === "manual") {
      await start("compact");
      expect(windows()).toEqual(rotated);
    }
  });

  it("再開と手動圧縮で別セッション・別作業ツリーの窓を動かさない", async () => {
    const subject = windowHooks(client);
    const otherTree = windowHooks(client);
    await subject.start("startup");
    await subject.start("startup", "b");
    await otherTree.start("startup");
    const original = subject.current();
    const unrelated = subject.current("b");
    const other = otherTree.windows();

    expect(unrelated).not.toBe(original);
    await subject.end();
    expect(subject.windows()).toContainEqual({ id: original, openedAt: epoch, closedAt: epoch });
    await subject.start("resume");
    const reopened = subject.current();
    expect(reopened).not.toBe(original);
    await subject.compact("manual");
    expect(subject.current()).not.toBe(reopened);
    expect(subject.current("b")).toBe(unrelated);
    expect(subject.windows()).toContainEqual({ id: unrelated, openedAt: epoch, closedAt: null });
    expect(otherTree.current()).toBe(other[0]?.id);
    expect(otherTree.windows()).toEqual(other);
  });

  // ----- 異常系 -----
  it("閉じた窓は壊れた JSON で開き直さない", async () => {
    const { start, end, hook, windows } = windowHooks(client);
    await start("startup");
    await end();
    const closed = windows();
    await hook("session-start", "{");
    await hook("session-start", { hook_event_name: "SessionStart", session_id: "invalid/session" });
    expect(windows()).toEqual(closed);
  });
});

describe("Claude の作業窓", () => {
  // ----- 異常系 -----
  it("閉じた窓は source の欠測や compact で開き直さない", async () => {
    const { start, end, hook, windows } = windowHooks("claude");
    await start("startup");
    await end();
    const closed = windows();
    await hook("session-start", { hook_event_name: "SessionStart" });
    await start("unknown");
    await start("compact");
    expect(windows()).toEqual(closed);
  });
});

const CALLERS = {
  shared: { env: {}, key: "" },
  claude: { env: { CLAUDE_CODE_SESSION_ID: "a" }, key: ".claude.a" },
  codex: { env: { CODEX_THREAD_ID: "a" }, key: ".codex.a" },
} as const;

type Caller = keyof typeof CALLERS;

const nowSec = () => Math.floor(Date.now() / 1000);

function rotateLock(caller: Caller) {
  const root = mkdtempSync(join(tmpdir(), "rotate-lock-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, ".agents/closed-loop");
  const state = join(root, "tmp/closed-loop");
  const marks = join(state, "marks");
  const bin = join(root, "bin");
  for (const path of [dir, marks, bin]) mkdirSync(path, { recursive: true });
  const script = join(dir, "marks.sh");
  copyFileSync(join(import.meta.dirname, "../.agents/closed-loop/marks.sh"), script);

  const { env, key } = CALLERS[caller];
  const slot = join(state, `.rotate${key}.slot`);
  const legacy = join(state, `.rotate${key}.lock`);
  const pointer = join(state, `current${key}`);
  const log = join(state, "unattributed.log");
  const base = {
    NODE_ENV: "test" as const,
    PATH: [bin, dirname(process.execPath), process.env["PATH"]].join(":"),
  };

  return {
    root,
    bin,
    slot,
    legacy,
    direct: (name: string) => run("sh", [script, name], { env: { ...base, ...env } }),
    hook: async (event: string, payload: object) => {
      const result = run("sh", [script, "--hook", event, caller], { env: base });
      result.child.stdin?.end(JSON.stringify({ session_id: "a", ...payload }));
      await result;
    },
    openWindow: (id: string, closed = false) => {
      mkdirSync(join(marks, id));
      writeFileSync(join(marks, id, "openedAt"), "100\n");
      if (closed) writeFileSync(join(marks, id, "closedAt"), "200\n");
      if (caller !== "shared") writeFileSync(join(marks, id, caller), "a\n\n");
      writeFileSync(pointer, `${id}\n`);
    },
    hold: (since: number | string) =>
      mkdirSync(join(slot, `held.${since}.1-other`), { recursive: true }),
    current: () => (existsSync(pointer) ? readFileSync(pointer, "utf8").trim() : null),
    windowIds: () => readdirSync(marks),
    lines: (id: string, name: string) => {
      const file = join(marks, id, name);
      return existsSync(file) ? readFileSync(file, "utf8").trimEnd().split("\n") : [];
    },
    diagnostics: () => (existsSync(log) ? readFileSync(log, "utf8") : ""),
  };
}

const waitForFile = (file: string) =>
  vi.waitFor(() => expect(existsSync(file)).toBe(true), { timeout: 10_000, interval: 20 });

const START = { hook_event_name: "SessionStart", source: "clear" };
const END = { hook_event_name: "SessionEnd", reason: "prompt_input_exit" };

describe.each(["shared", "claude", "codex"] as const)("%s の取り残された rotate lock", (caller) => {
  // ----- 正常系 -----
  it("古い印を引き継ぎ、閉じた窓ではなく次の窓へ打刻する", async () => {
    const repo = rotateLock(caller);
    repo.openWindow("w1-a", true);
    repo.hold(nowSec() - 100);
    await repo.direct("commitAt");

    const next = repo.current() ?? "";
    expect(repo.windowIds()).toHaveLength(2);
    expect(next).not.toBe("w1-a");
    expect(repo.lines(next, "commitAt")).toHaveLength(1);
    expect(repo.lines("w1-a", "commitAt")).toEqual([]);
    expect(readdirSync(repo.slot)).toEqual(["free"]);
    expect(repo.diagnostics()).toBe("");
  });

  it("ポインタが無くても古い印を引き継いで窓を開く", async () => {
    const repo = rotateLock(caller);
    repo.hold(nowSec() - 100);
    await repo.direct("commitAt");

    expect(repo.windowIds()).toHaveLength(1);
    expect(repo.lines(repo.current() ?? "", "commitAt")).toHaveLength(1);
  });

  // ----- 異常系 -----
  it.each([true, false])(
    "新しい印の間は、窓が閉じていても（%s）打刻を記録だけに残す",
    async (closed) => {
      const repo = rotateLock(caller);
      repo.openWindow("w1-a", closed);
      repo.hold(nowSec());
      await repo.direct("commitAt");

      expect(repo.windowIds()).toEqual(["w1-a"]);
      expect(repo.lines("w1-a", "commitAt")).toEqual([]);
      expect(repo.diagnostics()).toMatch(/^\d+ commitAt lock-timeout\n$/);
    },
  );

  it("新しい印の間は、窓が無くても開かず、照会は何も出さない", async () => {
    const repo = rotateLock(caller);
    repo.hold(nowSec());

    expect((await repo.direct("--window")).stdout).toBe("");
    expect(repo.windowIds()).toEqual([]);
    expect(repo.diagnostics()).toBe("");
  });
});

describe.each(["claude", "codex"] as const)("%s のフックと rotate lock", (caller) => {
  // ----- 正常系 -----
  it("古い印を引き継いで窓を回し、終了で閉じる", async () => {
    const repo = rotateLock(caller);
    repo.openWindow("w1-a");
    repo.hold(nowSec() - 100);
    await repo.hook("session-start", START);

    const next = repo.current() ?? "";
    expect(next).not.toBe("w1-a");
    expect(repo.lines("w1-a", "closedAt")).toHaveLength(1);
    await repo.hook("session-end", END);
    expect(repo.lines(next, "closedAt")).toHaveLength(1);
    expect(readdirSync(repo.slot)).toEqual(["free"]);
  });

  // ----- 異常系 -----
  it("新しい印の間は窓を回さず、閉じもしない", async () => {
    const repo = rotateLock(caller);
    repo.openWindow("w1-a");
    repo.hold(nowSec());
    await repo.hook("session-start", START);
    await repo.hook("session-end", END);

    expect(repo.windowIds()).toEqual(["w1-a"]);
    expect(repo.lines("w1-a", "closedAt")).toEqual([]);
  });
});

describe("rotate lock の受け渡し", () => {
  // ----- 正常系 -----
  it.each(["abc", "0123", "99999999999999999999", String(nowSec() + 1000)])(
    "時刻として信じられない印 %s を引き継ぐ",
    async (since) => {
      const repo = rotateLock("shared");
      repo.openWindow("w1-a");
      repo.hold(since);
      await repo.direct("commitAt");
      expect(repo.lines("w1-a", "commitAt")).toHaveLength(1);
    },
  );

  it.each([
    [60, 0],
    [61, 1],
  ])("%s 秒前の印の下では打刻が %s 件入る", async (age, stamped) => {
    const repo = rotateLock("shared");
    repo.openWindow("w1-a");
    repo.hold(1_000_000_000 - age);
    writeFileSync(join(repo.bin, "date"), "#!/bin/sh\necho 1000000000\n");
    chmodSync(join(repo.bin, "date"), 0o755);
    await repo.direct("commitAt");
    expect(repo.lines("w1-a", "commitAt")).toHaveLength(stamped);
  });

  it("印を失った空の置き場から回復する", async () => {
    const repo = rotateLock("shared");
    mkdirSync(repo.slot);
    await repo.direct("commitAt");
    expect(repo.lines(repo.current() ?? "", "commitAt")).toHaveLength(1);
  });

  it("古い版が残した古いロックを片付ける", async () => {
    const repo = rotateLock("shared");
    repo.openWindow("w1-a");
    mkdirSync(repo.legacy);
    utimesSync(repo.legacy, 1, 1);
    await repo.direct("commitAt");
    expect(repo.lines("w1-a", "commitAt")).toHaveLength(1);
    expect(existsSync(repo.legacy)).toBe(false);
  });

  it.each([true, false])(
    "同時に打刻しても窓は一つで、打刻を失わない（古い印: %s）",
    async (stale) => {
      const repo = rotateLock("shared");
      if (stale) repo.hold(nowSec() - 100);
      await Promise.all(Array.from({ length: 8 }, () => repo.direct("commitAt")));
      expect(repo.windowIds()).toEqual([repo.current()]);
      expect(repo.lines(repo.current() ?? "", "commitAt")).toHaveLength(8);
      expect(readdirSync(repo.slot)).toEqual(["free"]);
    },
  );

  // ----- 異常系 -----
  it("古い版が持っている新しいロックを奪わない", async () => {
    const repo = rotateLock("shared");
    repo.openWindow("w1-a");
    mkdirSync(repo.legacy);
    await repo.direct("commitAt");
    expect(repo.lines("w1-a", "commitAt")).toEqual([]);
    expect(existsSync(repo.legacy)).toBe(true);
  });

  it("引き継がれた保持者は、再開してもポインタも他者の印も動かさない", async () => {
    const repo = rotateLock("shared");
    repo.openWindow("w1-a", true);
    const reached = join(repo.root, "reached");
    const resume = join(repo.root, "resume");
    const fake = join(repo.bin, "mv");
    writeFileSync(
      fake,
      `#!/bin/sh
for dest; do :; done
case "$dest" in
  */current) : >"${reached}"; while [ ! -e "${resume}" ]; do sleep 0.05; done ;;
esac
PATH=\${PATH#*:} exec mv "$@"
`,
    );
    chmodSync(fake, 0o755);
    const stalled = repo.direct("commitAt");
    await waitForFile(reached);
    rmSync(fake);
    const [held = ""] = readdirSync(repo.slot);
    renameSync(join(repo.slot, held), join(repo.slot, `held.${nowSec()}.1-other`));
    writeFileSync(resume, "");
    await stalled;

    expect(repo.current()).toBe("w1-a");
    expect(repo.windowIds()).toEqual(["w1-a"]);
    expect(readdirSync(repo.slot)).toEqual([expect.stringMatching(/\.1-other$/)]);
    expect(repo.diagnostics()).toMatch(/^\d+ commitAt open-failed\n$/);
  });
});
