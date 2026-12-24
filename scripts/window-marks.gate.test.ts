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
