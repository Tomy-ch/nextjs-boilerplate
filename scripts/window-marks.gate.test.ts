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

const SHELLS = [["sh"], ["bash", "--posix"]] as const;

const NOW = 1_000_000_000;
const OLD = "w1-a";

function rotateLock(caller: Caller, [shell, ...flags]: readonly [string, ...string[]] = ["sh"]) {
  const root = mkdtempSync(join(tmpdir(), "rotate-lock-"));
  const stopped = join(root, "stopped");
  const running: Promise<unknown>[] = [];
  onTestFinished(async () => {
    writeFileSync(stopped, "");
    await Promise.allSettled(running);
    rmSync(root, { recursive: true, force: true });
  });
  const dir = join(root, ".agents/closed-loop");
  const state = join(root, "tmp/closed-loop");
  const marks = join(state, "marks");
  const bin = join(root, "bin");
  for (const path of [dir, marks, bin]) mkdirSync(path, { recursive: true });
  const script = join(dir, "marks.sh");
  copyFileSync(join(import.meta.dirname, "../.agents/closed-loop/marks.sh"), script);

  const { env, key } = CALLERS[caller];
  const slot = join(state, `.rotate${key}.slot`);
  const pointer = join(state, `current${key}`);
  const base = {
    NODE_ENV: "test" as const,
    PATH: [bin, dirname(process.execPath), process.env["PATH"]].join(":"),
  };
  const read = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : null);

  function command(name: string, body: string) {
    writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  }

  function start(args: readonly string[], extra: Record<string, string>) {
    const result = run(shell, [...flags, script, ...args], {
      env: { ...base, ...extra },
      timeout: 30_000,
    });
    running.push(result.catch(() => undefined));
    return result;
  }

  const setClock = (epochSec: number) => command("date", `[ "$*" = +%s ] && echo ${epochSec}`);
  setClock(NOW);

  async function pauseMove(pattern: string, begin: () => Promise<unknown>[]) {
    const resumed = join(root, "resumed");
    command(
      "mv",
      `for dest; do :; done
case "$dest" in
  ${pattern})
    : >"${root}/reached.$$"
    while [ ! -e "${resumed}" ]; do
      if [ -e "${stopped}" ] || [ ! -d "${root}" ]; then exit 1; fi
      sleep 0.05
    done ;;
esac
PATH=\${PATH#*:} exec mv "$@"`,
    );
    const paused = begin();
    await vi.waitFor(
      () => {
        const reached = readdirSync(root).filter((name) => name.startsWith("reached."));
        expect(reached).toHaveLength(paused.length);
      },
      { timeout: 10_000, interval: 20 },
    );
    rmSync(join(bin, "mv"));
    return {
      resume: async () => {
        writeFileSync(resumed, "");
        await Promise.all(paused);
      },
    };
  }

  return {
    slot,
    legacy: join(state, `.rotate${key}.lock`),
    setClock,
    command,
    direct: (name: string, extra: Record<string, string> = env) => start([name], extra),
    directWithoutStderr: (name: string, extra: Record<string, string>) =>
      run(shell, ["-c", 'exec "$0" "$@" 2>&-', shell, script, name], {
        env: { ...base, ...extra },
      }),
    hook: async (event: string, payload: object, extra: Record<string, string> = {}) => {
      const result = start(["--hook", event, caller], extra);
      result.child.stdin?.end(JSON.stringify({ session_id: "a", ...payload }));
      await result;
    },
    openWindow: (closed = false) => {
      mkdirSync(join(marks, OLD));
      writeFileSync(join(marks, OLD, "openedAt"), "100\n");
      if (closed) writeFileSync(join(marks, OLD, "closedAt"), "200\n");
      if (caller !== "shared") writeFileSync(join(marks, OLD, caller), "a\n\n");
      writeFileSync(pointer, `${OLD}\n`);
    },
    hold: (since: number | string) => {
      const name = `held.${since}.1-other`;
      mkdirSync(join(slot, name), { recursive: true });
      writeFileSync(join(slot, name, "next.1-other"), "w1-other\n");
      return name;
    },
    pauseMove,
    killAtMove: async (pattern: string, begin: () => ReturnType<typeof start>) => {
      let target: ReturnType<typeof start> | undefined;
      await pauseMove(pattern, () => {
        target = begin();
        return [target];
      });
      target?.child.kill("SIGKILL");
      writeFileSync(stopped, "");
      await expect(target).rejects.toMatchObject({ signal: "SIGKILL" });
    },
    root,
    point: (value: string) => writeFileSync(pointer, value),
    current: () => read(pointer)?.trim() ?? null,
    windowIds: () => readdirSync(marks),
    mark: (id: string | null, name: string) => read(join(marks, id ?? "", name)),
    slotEntries: () => readdirSync(slot),
    held: (name: string) => read(join(slot, name, "next.1-other")),
    diagnostics: () => read(join(state, "unattributed.log")),
  };
}

const START = { hook_event_name: "SessionStart", source: "clear" };
const END = { hook_event_name: "SessionEnd", reason: "prompt_input_exit" };

describe.each(["shared", "claude", "codex"] as const)("%s の rotate lock", (caller) => {
  // ----- 正常系 -----
  it("古い印を引き継ぎ、閉じた窓ではなく次の窓へ打刻する", async () => {
    const repo = rotateLock(caller);
    repo.openWindow(true);
    repo.hold(NOW - 61);
    await repo.direct("commitAt");

    const next = repo.current();
    expect(repo.windowIds()).toHaveLength(2);
    expect(next).not.toBe(OLD);
    expect(repo.mark(next, "openedAt")).toBe(`${NOW}\n`);
    expect(repo.mark(next, "commitAt")).toBe(`${NOW}\n`);
    expect(repo.mark(OLD, "commitAt")).toBeNull();
    expect(repo.mark(OLD, "closedAt")).toBe("200\n");
    expect(repo.slotEntries()).toEqual(["free"]);
    expect(readdirSync(join(repo.slot, "free"))).toEqual([]);
    expect(repo.diagnostics()).toBeNull();
  });

  it("繰り返した打刻を、届いた順に足す", async () => {
    const repo = rotateLock(caller);
    repo.openWindow();
    await repo.direct("commitAt");
    repo.setClock(NOW + 5);
    await repo.direct("commitAt");
    expect(repo.mark(OLD, "commitAt")).toBe(`${NOW}\n${NOW + 5}\n`);
  });

  it.each([true, false])(
    "直接の openedAt は、開いた事実を一度だけ記録する（閉じた窓: %s）",
    async (closed) => {
      const repo = rotateLock(caller);
      if (closed) repo.openWindow(true);
      await repo.direct("openedAt");
      expect(repo.windowIds()).toHaveLength(closed ? 2 : 1);
      expect(repo.mark(repo.current(), "openedAt")).toBe(`${NOW}\n`);
    },
  );

  it("新しい印の間も、既に在る窓は照会できる", async () => {
    const repo = rotateLock(caller);
    repo.openWindow();
    const held = repo.hold(NOW);
    expect((await repo.direct("--window")).stdout).toBe(`${OLD}\n`);
    expect((await repo.direct("--list")).stdout).toBe("openedAt 100\n");
    expect(repo.slotEntries()).toEqual([held]);
  });

  it("閉じた窓も、開き直さずに照会できる", async () => {
    const repo = rotateLock(caller);
    repo.openWindow(true);
    expect((await repo.direct("--window")).stdout).toBe(`${OLD}\n`);
    expect(repo.windowIds()).toEqual([OLD]);
    expect(existsSync(repo.slot)).toBe(false);
  });

  it("窓が無いときの照会は、窓を開いて返す", async () => {
    const repo = rotateLock(caller);
    const { stdout } = await repo.direct("--window");
    expect(repo.windowIds()).toEqual([stdout.trim()]);
    expect(repo.current()).toBe(stdout.trim());
    expect(repo.mark(repo.current(), "openedAt")).toBe(`${NOW}\n`);
    expect((await repo.direct("--window")).stdout).toBe(stdout);
  });

  it("窓が無いときの一覧は、何も出さず、窓も開かない", async () => {
    const repo = rotateLock(caller);
    expect((await repo.direct("--list")).stdout).toBe("");
    expect(repo.windowIds()).toEqual([]);
  });

  it("消えた窓を指すポインタからでも、次の窓を開く", async () => {
    const repo = rotateLock(caller);
    repo.point("w1-gone\n");
    await repo.direct("commitAt");
    expect(repo.windowIds()).toEqual([repo.current()]);
    expect(repo.mark(repo.current(), "commitAt")).toBe(`${NOW}\n`);
  });

  it("古い版が残した古いロックを片付ける", async () => {
    const repo = rotateLock(caller);
    repo.openWindow();
    mkdirSync(repo.legacy);
    const old = Date.now() / 1000 - 180;
    utimesSync(repo.legacy, old, old);
    await repo.direct("commitAt");
    expect(repo.mark(OLD, "commitAt")).toBe(`${NOW}\n`);
    expect(existsSync(repo.legacy)).toBe(false);
  });

  // ----- 異常系 -----
  it.each([true, false])("新しい印の間は、打刻を記録だけに残す（閉じた窓: %s）", async (closed) => {
    const repo = rotateLock(caller);
    repo.openWindow(closed);
    const held = repo.hold(NOW);
    const { stderr } = await repo.direct("commitAt");

    expect(stderr).toBe("打刻していません: commitAt (lock-timeout)\n");
    expect(repo.windowIds()).toEqual([OLD]);
    expect(repo.current()).toBe(OLD);
    expect(repo.mark(OLD, "commitAt")).toBeNull();
    expect(repo.slotEntries()).toEqual([held]);
    expect(repo.held(held)).toBe("w1-other\n");
    expect(repo.diagnostics()).toBe(`${NOW} commitAt lock-timeout\n`);
  });

  it("新しい印の間は、窓が無くても開かず、照会は何も出さない", async () => {
    const repo = rotateLock(caller);
    repo.hold(NOW);
    expect(await repo.direct("--window")).toMatchObject({ stdout: "", stderr: "" });
    expect(await repo.direct("--list")).toMatchObject({ stdout: "", stderr: "" });
    expect(repo.windowIds()).toEqual([]);
    expect(repo.diagnostics()).toBeNull();
  });

  it.each([
    [2, "open-failed", 0],
    [3, "open-failed", 0],
    [4, "stamp-failed", 1],
  ])(
    "%s 回目の時刻の取得に失敗したら理由を残し、次の打刻で回復する",
    async (nth, reason, opened) => {
      const repo = rotateLock(caller);
      const calls = `"${repo.root}/dates"`;
      repo.command(
        "date",
        `echo >>${calls}; echo ${NOW}; [ "$(($(wc -l <${calls})))" -ne ${nth} ]`,
      );
      const { stderr } = await repo.direct("commitAt");
      expect(stderr).toBe(`打刻していません: commitAt (${reason})\n`);
      expect(repo.diagnostics()).toBe(`${NOW} commitAt ${reason}\n`);
      expect(repo.windowIds()).toHaveLength(opened);
      expect(repo.current() === null).toBe(opened === 0);

      repo.setClock(NOW + 5);
      await repo.direct("commitAt");
      expect(repo.windowIds()).toEqual([repo.current()]);
      expect(repo.mark(repo.current(), "commitAt")).toBe(`${NOW + 5}\n`);
    },
  );

  it("古い版が持っている新しいロックを奪わない", async () => {
    const repo = rotateLock(caller);
    repo.openWindow();
    mkdirSync(repo.legacy);
    await repo.direct("commitAt");
    expect(repo.mark(OLD, "commitAt")).toBeNull();
    expect(existsSync(repo.legacy)).toBe(true);
    expect(repo.diagnostics()).toBe(`${NOW} commitAt lock-timeout\n`);
  });
});

describe.each(["claude", "codex"] as const)("%s のフックと rotate lock", (caller) => {
  // ----- 正常系 -----
  it("古い印を引き継いで窓を回し、終了で閉じる", async () => {
    const repo = rotateLock(caller);
    repo.openWindow();
    repo.hold(NOW - 61);
    await repo.hook("session-start", START);

    const next = repo.current();
    expect(next).not.toBe(OLD);
    expect(repo.mark(OLD, "closedAt")).toBe(`${NOW}\n`);
    await repo.hook("session-end", END);
    expect(repo.mark(next, "closedAt")).toBe(`${NOW}\n`);
    expect(repo.slotEntries()).toEqual(["free"]);
  });

  it("会話の記録の場所が届かないフックは、記録済みの場所を保つ", async () => {
    const repo = rotateLock(caller);
    const transcript_path = "/logs/a.jsonl";
    await repo.hook("session-start", { ...START, transcript_path });
    await repo.hook("session-start", { ...START, source: "resume" });
    expect(repo.mark(repo.current(), caller)).toBe(`a\n${transcript_path}\n`);
  });

  it("閉じた窓の出どころは書き換えない", async () => {
    const repo = rotateLock(caller);
    repo.openWindow(true);
    await repo.hook("session-end", { ...END, transcript_path: "/logs/b.jsonl" });
    expect(repo.mark(OLD, caller)).toBe("a\n\n");
    expect(repo.mark(OLD, "closedAt")).toBe("200\n");
  });

  // ----- 異常系 -----
  it("イベント名が合わないペイロードでは何もしない", async () => {
    const repo = rotateLock(caller);
    await repo.hook("session-start", END);
    expect(repo.windowIds()).toEqual([]);
  });

  it("新しい印の間は窓を回さず、閉じもしない", async () => {
    const repo = rotateLock(caller);
    repo.openWindow();
    const held = repo.hold(NOW);
    await repo.hook("session-start", START);
    await repo.hook("session-end", END);

    expect(repo.windowIds()).toEqual([OLD]);
    expect(repo.mark(OLD, "closedAt")).toBeNull();
    expect(repo.slotEntries()).toEqual([held]);
  });

  it("引き継がれたフックは、再開しても出どころを書き換えない", async () => {
    const repo = rotateLock(caller);
    repo.openWindow();
    const resumed = { ...START, source: "resume" };
    const { resume } = await repo.pauseMove(`*/${OLD}/${caller}`, () => [
      repo.hook("session-start", { ...resumed, transcript_path: "/logs/old.jsonl" }),
    ]);
    repo.setClock(NOW + 61);
    await repo.hook("session-start", { ...resumed, transcript_path: "/logs/new.jsonl" });
    await resume();

    expect(repo.mark(OLD, caller)).toBe("a\n/logs/new.jsonl\n");
  });

  it("引き継がれたフックは、再開しても終了時刻を書き換えない", async () => {
    const repo = rotateLock(caller);
    repo.openWindow();
    const { resume } = await repo.pauseMove("*/closedAt", () => [repo.hook("session-end", END)]);
    repo.setClock(NOW + 61);
    await repo.hook("session-end", END);
    await resume();

    expect(repo.mark(OLD, "closedAt")).toBe(`${NOW + 61}\n`);
    expect(repo.slotEntries()).toEqual(["free"]);
  });
});

describe.each(SHELLS.map((shell) => ({ name: shell.join(" "), shell })))(
  "$name での rotate lock の競合",
  ({ shell }) => {
    // ----- 正常系 -----
    it("同じ古い印を二つが同時に取りに来ても、順に打刻する", async () => {
      const repo = rotateLock("shared", shell);
      repo.hold(NOW - 61);
      const { resume } = await repo.pauseMove("*/held.*", () => [
        repo.direct("commitAt"),
        repo.direct("commitAt"),
      ]);
      await resume();
      expect(repo.windowIds()).toEqual([repo.current()]);
      expect(repo.mark(repo.current(), "commitAt")).toBe(`${NOW}\n${NOW}\n`);
      expect(repo.slotEntries()).toEqual(["free"]);
    });

    it("ロックがまだ無い所へ二つが同時に来ても、窓を一つだけ開く", async () => {
      const repo = rotateLock("shared", shell);
      const { resume } = await repo.pauseMove("*/closed-loop/", () => [
        repo.direct("commitAt"),
        repo.direct("commitAt"),
      ]);
      await resume();
      expect(repo.windowIds()).toEqual([repo.current()]);
      expect(repo.mark(repo.current(), "commitAt")).toBe(`${NOW}\n${NOW}\n`);
      expect(repo.slotEntries()).toEqual(["free"]);
    });

    it.each([
      ["ポインタを替える", "*/current"],
      ["窓を置く", "*/marks/*"],
    ])("%s直前に強制終了しても、次の打刻が回復し、孤児の窓を残さない", async (_, pattern) => {
      const repo = rotateLock("shared", shell);
      repo.openWindow(true);
      await repo.killAtMove(pattern, () => repo.direct("commitAt"));
      expect(repo.slotEntries()).toEqual([expect.stringMatching(`^held\\.${NOW}\\.`)]);
      repo.setClock(NOW + 61);
      await repo.direct("commitAt");

      expect(repo.windowIds()).toHaveLength(2);
      expect(repo.mark(repo.current(), "commitAt")).toBe(`${NOW + 61}\n`);
      expect(repo.slotEntries()).toEqual(["free"]);
      expect(readdirSync(join(repo.slot, "free"))).toEqual([]);
    });
  },
);

describe("呼び出し元の判別", () => {
  // ----- 正常系 -----
  it("Codex の閉じた窓は、自動圧縮の後でも次の窓を開く", async () => {
    const repo = rotateLock("codex");
    repo.openWindow(true);
    await repo.hook("session-start", { ...START, source: "compact" });
    expect(repo.windowIds()).toHaveLength(2);
    expect(repo.current()).not.toBe(OLD);
  });

  it("Claude の開始フックが渡したセッションを、環境のセッションより優先する", async () => {
    const repo = rotateLock("claude");
    const envFile = join(repo.root, "env");
    await repo.hook("session-start", START, { CLAUDE_ENV_FILE: envFile });
    expect(readFileSync(envFile, "utf8")).toBe("export NJBP_CLAUDE_SESSION_ID=a\n");

    await repo.direct("commitAt", { NJBP_CLAUDE_SESSION_ID: "a", CLAUDE_CODE_SESSION_ID: "b" });
    expect(repo.windowIds()).toEqual([repo.current()]);
    expect(repo.mark(repo.current(), "commitAt")).toBe(`${NOW}\n`);
  });

  // ----- 異常系 -----
  it("形の合わない Claude のセッションは、共有の窓へ入れず理由を残す", async () => {
    const repo = rotateLock("shared");
    const { stderr } = await repo.direct("commitAt", { CLAUDE_CODE_SESSION_ID: "../bad" });
    expect(stderr).toBe("打刻していません: commitAt (invalid-id)\n");
    expect(repo.windowIds()).toEqual([]);
    expect(repo.diagnostics()).toBe(`${NOW} commitAt invalid-id\n`);
  });

  it("出どころの無い窓を指す Codex のポインタは辿らない", async () => {
    const repo = rotateLock("codex");
    repo.openWindow();
    rmSync(join(repo.root, "tmp/closed-loop/marks", OLD, "codex"));
    await repo.direct("commitAt");
    expect(repo.mark(OLD, "commitAt")).toBeNull();
    expect(repo.diagnostics()).toBe(`${NOW} commitAt invalid-pointer\n`);
  });

  it("stderr が閉じていても、理由を記録に残して正常に終わる", async () => {
    const repo = rotateLock("shared");
    await repo.directWithoutStderr("commitAt", { CLOSED_LOOP_CODEX: "1" });
    expect(repo.diagnostics()).toBe(`${NOW} commitAt missing-id\n`);
  });

  it("空のポインタは、窓が無いものとして扱う", async () => {
    const repo = rotateLock("shared");
    repo.point("");
    await repo.direct("commitAt");
    expect(repo.windowIds()).toEqual([repo.current()]);
  });

  it("知らない名前は終了コード 2 で拒み、何も作らない", async () => {
    const repo = rotateLock("shared");
    await expect(repo.direct("comitAt")).rejects.toMatchObject({ code: 2 });
    expect(repo.windowIds()).toEqual([]);
  });
});

describe("rotate lock の受け渡し", () => {
  // ----- 正常系 -----
  it.each([
    ["61 秒前", NOW - 61, NOW],
    ["61 秒先", NOW + 61, NOW],
    ["数字でない", "abc", NOW],
    ["先頭がゼロ", "0123", 123],
    ["桁が多すぎる", "99999999999999999999", NOW],
    ["空", "", NOW],
  ])("時刻が%sの印を引き継ぐ", async (_, since, clock) => {
    const repo = rotateLock("shared");
    repo.openWindow();
    repo.setClock(clock);
    repo.hold(since);
    await repo.direct("commitAt");
    expect(repo.mark(OLD, "commitAt")).toBe(`${clock}\n`);
  });

  it("印を失った空の置き場から回復する", async () => {
    const repo = rotateLock("shared");
    mkdirSync(repo.slot);
    await repo.direct("commitAt");
    expect(repo.mark(repo.current(), "commitAt")).toBe(`${NOW}\n`);
  });

  it("終了のシグナルを受けた保持者は、打刻へ進まずに印を返す", async () => {
    const repo = rotateLock("shared");
    repo.openWindow(true);
    let holder: ReturnType<typeof repo.direct> | undefined;
    const { resume } = await repo.pauseMove("*/marks/*", () => {
      holder = repo.direct("commitAt");
      return [holder];
    });
    holder?.child.kill("SIGTERM");
    await resume();
    expect((await holder)?.stderr).toBe("");
    expect(repo.diagnostics()).toBeNull();
    expect(repo.mark(repo.current(), "commitAt")).toBeNull();
    expect(repo.slotEntries()).toEqual(["free"]);
  });

  it("古い版のロックの古さを確かめられなくても、最後の試行で片付ける", async () => {
    const repo = rotateLock("codex");
    repo.openWindow();
    repo.command("find", `echo >>"${repo.root}/finds"; exit 1`);
    mkdirSync(repo.legacy);
    await repo.direct("commitAt");
    expect(readFileSync(join(repo.root, "finds"), "utf8")).toHaveLength(8);
    expect(repo.mark(OLD, "commitAt")).toBe(`${NOW}\n`);
    expect(existsSync(repo.legacy)).toBe(false);
  });

  // ----- 異常系 -----
  it("確かめる途中で古い版のロックが入れ替わっても、新しいほうを奪わない", async () => {
    const repo = rotateLock("codex");
    repo.openWindow();
    repo.command(
      "find",
      `[ ! -e "${repo.root}/swapped" ] || exit 0
: >"${repo.root}/swapped"; rmdir "$1"; mkdir "$1"; exit 1`,
    );
    mkdirSync(repo.legacy);
    await repo.direct("commitAt");
    expect(repo.mark(OLD, "commitAt")).toBeNull();
    expect(existsSync(repo.legacy)).toBe(true);
    expect(repo.diagnostics()).toBe(`${NOW} commitAt lock-timeout\n`);
  });

  it.each([NOW - 60, NOW + 60])("ちょうど 60 秒ずれた印 %s は奪わない", async (since) => {
    const repo = rotateLock("shared");
    repo.openWindow();
    const held = repo.hold(since);
    await repo.direct("commitAt");
    expect(repo.mark(OLD, "commitAt")).toBeNull();
    expect(repo.slotEntries()).toEqual([held]);
    expect(repo.diagnostics()).toBe(`${NOW} commitAt lock-timeout\n`);
  });

  it.each([
    ["打刻", "commitAt", "*/commitAt"],
    ["終了", "closedAt", "*/closedAt"],
  ])("引き継がれた保持者は、再開しても閉じた窓へ%sを書けない", async (_, name, pattern) => {
    const repo = rotateLock("shared");
    repo.openWindow();
    const { resume } = await repo.pauseMove(pattern, () => [repo.direct(name)]);
    repo.setClock(NOW + 61);
    await repo.direct("closedAt");
    await resume();

    expect(repo.mark(OLD, "closedAt")).toBe(`${NOW + 61}\n`);
    expect(repo.mark(OLD, "commitAt")).toBeNull();
    expect(repo.slotEntries()).toEqual(["free"]);
    expect(repo.diagnostics()).toBe(`${NOW + 61} ${name} stamp-failed\n`);
  });

  it("引き継ぎの掃除に遅れた公開が重なっても、中身の無い窓を出さない", async () => {
    const repo = rotateLock("codex");
    repo.openWindow(true);
    await repo.killAtMove("*/marks/*", () => repo.direct("commitAt"));
    repo.setClock(NOW + 61);
    repo.command(
      "rm",
      `PATH=\${PATH#*:}
rm "$@"
mv "${repo.slot}"/held.*/window.* "${repo.root}/tmp/closed-loop/marks/w1-late" 2>/dev/null || :`,
    );
    await repo.direct("commitAt");
    expect(repo.windowIds().sort()).toEqual([OLD, repo.current()].sort());
  });

  it("前の保持者の公開が掃除より先に届いたら、その窓を引き継ぐ", async () => {
    const repo = rotateLock("codex");
    repo.openWindow(true);
    await repo.killAtMove("*/marks/*", () => repo.direct("commitAt"));
    const late = repo.current();
    repo.setClock(NOW + 61);
    repo.command(
      "mv",
      `PATH=\${PATH#*:}
case "$2" in */drop.*) mv "$1" "${repo.root}/tmp/closed-loop/marks/${late}" ;; esac
exec mv "$@"`,
    );
    await repo.direct("commitAt");
    expect(repo.current()).toBe(late);
    expect(repo.windowIds()).toHaveLength(2);
    expect(repo.mark(late, "openedAt")).toBe(`${NOW}\n`);
    expect(repo.mark(late, "codex")).toBe("a\n\n");
    expect(repo.mark(late, "commitAt")).toBe(`${NOW + 61}\n`);
  });

  it("初期化の途中で別の処理がロックを取っても、二つ目の印を作らない", async () => {
    const repo = rotateLock("shared");
    repo.openWindow();
    const { resume } = await repo.pauseMove("*/closed-loop/", () => [repo.direct("commitAt")]);
    const held = repo.hold(NOW);
    await resume();

    expect(repo.slotEntries()).toEqual([held]);
    expect(repo.mark(OLD, "commitAt")).toBeNull();
    expect(repo.diagnostics()).toBe(`${NOW} commitAt lock-timeout\n`);
  });

  it("引き継がれた保持者は、次の保持者が作業中でも、その印を返さない", async () => {
    const repo = rotateLock("shared");
    repo.openWindow();
    const { resume } = await repo.pauseMove("*/commitAt", () => [repo.direct("commitAt")]);
    const [held = ""] = repo.slotEntries();
    expect(held).toEqual(expect.stringMatching(`^held\\.${NOW}\\.`));
    const next = `held.${NOW + 61}.1-other`;
    renameSync(join(repo.slot, held), join(repo.slot, next));
    await resume();

    expect(repo.slotEntries()).toEqual([next]);
    expect(repo.mark(OLD, "commitAt")).toBeNull();
  });

  it.each([
    ["ポインタを替える", "*/current"],
    ["窓を置く", "*/marks/*"],
  ])("%s直前で引き継がれた保持者は、再開しても次の窓を変えられない", async (_, pattern) => {
    const repo = rotateLock("shared");
    repo.openWindow(true);
    const { resume } = await repo.pauseMove(pattern, () => [repo.direct("commitAt")]);
    repo.setClock(NOW + 61);
    await repo.direct("commitAt");
    const next = repo.current();
    await resume();

    expect(repo.current()).toBe(next);
    expect(repo.windowIds().sort()).toEqual([OLD, next].sort());
    expect(repo.mark(next, "commitAt")).toBe(`${NOW + 61}\n`);
    expect(repo.diagnostics()).toBe(`${NOW + 61} commitAt open-failed\n`);
  });
});
