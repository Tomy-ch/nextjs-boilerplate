import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { zstdCompressSync } from "node:zlib";

import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";

import type { ClosedLoopWindow } from "./marks-store";
import { parseObservation } from "./observation";
import { reportWindowObservation } from "./report";
import { toProjectSlug } from "./transcript";
import { readWindowObservation } from "./window-observation";

const base: ClosedLoopWindow = { id: "w60-local", marks: { openedAt: [60], closedAt: [120] } };
const stamp = "1970-01-01T00:01:15Z";

function fixture() {
  const temp = mkdtempSync(join(realpathSync(tmpdir()), "window-observation-"));
  onTestFinished(() => rmSync(temp, { recursive: true, force: true }));
  const root = join(temp, "worktree");
  mkdirSync(root);
  execFileSync("git", ["init", "-q", root]);
  const claudeHome = join(temp, "claude");
  const codexHome = join(temp, "codex");
  vi.stubEnv("CLAUDE_CONFIG_DIR", claudeHome);
  vi.stubEnv("CODEX_HOME", codexHome);
  const claude = {
    root,
    sessionId: "session-a",
    transcriptPath: join(claudeHome, "projects", toProjectSlug(root), "run.jsonl"),
  };
  const codex = {
    root,
    sessionId: "session-a",
    transcriptPath: join(codexHome, "sessions", "run.jsonl"),
  };
  mkdirSync(dirname(claude.transcriptPath), { recursive: true });
  mkdirSync(dirname(codex.transcriptPath), { recursive: true });
  return { claude, codex, root, temp, codexHome };
}

function claudeLine(cwd: string, sessionId = "session-a", timestamp = stamp): string {
  return JSON.stringify({
    type: "user",
    sessionId,
    cwd,
    timestamp,
    message: { content: "手元だけの発話" },
  });
}

function codexLines(root: string, turnRoots: readonly string[] = []): string {
  const prompt = JSON.stringify({
    type: "event_msg",
    timestamp: stamp,
    payload: { type: "user_message" },
  });
  return [
    JSON.stringify({ type: "session_meta", payload: { id: "session-a", cwd: root } }),
    prompt,
    ...turnRoots.flatMap((cwd) => [
      JSON.stringify({ type: "turn_context", timestamp: stamp, payload: { cwd } }),
      prompt,
    ]),
  ].join("\n");
}

afterEach(() => vi.unstubAllEnvs());

describe("readWindowObservation", () => {
  it("Claude Code の窓ではセッション、作業ツリー、時刻が一致した出来事だけを数える", () => {
    const { claude, root, temp } = fixture();
    const nested = join(root, "another-checkout");
    mkdirSync(nested);
    execFileSync("git", ["init", "-q", nested]);
    writeFileSync(
      claude.transcriptPath,
      [
        claudeLine(root),
        claudeLine(root),
        claudeLine(root, "session-b"),
        claudeLine(root, "session-a", "1970-01-01T00:02:01Z"),
        claudeLine(temp),
        claudeLine(nested),
        claudeLine(join(root, "missing")),
        claudeLine("relative"),
      ].join("\n"),
    );
    const result = readWindowObservation({ ...base, claude });
    expect(result.observation).toMatchObject({
      humanPrompts: 2,
      toolCalls: 0,
      toolFailures: 0,
      interrupts: 0,
    });
    expect(result.claudeEvents).toHaveLength(2);
    expect(result.hasMaterial).toBe(true);
  });

  it("Codex が別の作業ツリーへ移動した区間と成否が不明な結果を数えない", () => {
    const { codex, root, temp } = fixture();
    writeFileSync(codex.transcriptPath, codexLines(root, [temp, root, root]));
    const result = readWindowObservation({ ...base, codex });
    expect(result.observation).toMatchObject({
      client: "codex",
      humanPrompts: 3,
      toolCalls: 0,
      interrupts: 0,
    });
    expect(result.observation.toolFailures).toBeUndefined();
    expect(result.claudeEvents).toEqual([]);
    expect(result.hasMaterial).toBe(true);
  });

  it("Codex の記録が移動した場合は同名のアーカイブを読む", () => {
    const { codex, codexHome, root } = fixture();
    const archive = join(codexHome, "archived_sessions");
    mkdirSync(archive);
    writeFileSync(join(archive, "run.jsonl"), codexLines(root));
    expect(readWindowObservation({ ...base, codex }).observation.humanPrompts).toBe(1);
  });

  it.each(["sessions", "archived_sessions"])(
    "Codex の記録が圧縮された場合は %s にある同名の圧縮ファイルを読む",
    (directory) => {
      const { codex, codexHome, root } = fixture();
      mkdirSync(join(codexHome, directory), { recursive: true });
      writeFileSync(
        join(codexHome, directory, "run.jsonl.zst"),
        zstdCompressSync(codexLines(root)),
      );
      expect(readWindowObservation({ ...base, codex }).observation.humanPrompts).toBe(1);
    },
  );

  it("Codex の圧縮されていない記録があれば、圧縮ファイルより優先する", () => {
    const { codex, root } = fixture();
    writeFileSync(codex.transcriptPath, codexLines(root, [root]));
    writeFileSync(`${codex.transcriptPath}.zst`, zstdCompressSync(codexLines(root)));
    expect(readWindowObservation({ ...base, codex }).observation.humanPrompts).toBe(2);
  });

  it("Codex の記録が検証に落ちたら、圧縮ファイルへ切り替えず欠測にする", () => {
    const { codex, root, temp } = fixture();
    symlinkSync(join(temp, "missing.jsonl"), codex.transcriptPath);
    writeFileSync(`${codex.transcriptPath}.zst`, zstdCompressSync(codexLines(root)));
    const result = readWindowObservation({ ...base, codex });
    expect(result.observation.humanPrompts).toBeUndefined();
    expect(result.hasMaterial).toBe(false);
  });

  it("Codex の圧縮ファイルが壊れていれば欠測にする", () => {
    const { codex, root } = fixture();
    writeFileSync(`${codex.transcriptPath}.zst`, codexLines(root));
    expect(readWindowObservation({ ...base, codex }).observation.humanPrompts).toBeUndefined();
  });

  it("設定先を指定しない場合は各クライアントの既定の保管先を使う", () => {
    const { temp, root, claude, codex } = fixture();
    vi.stubEnv("HOME", temp);
    vi.stubEnv("CLAUDE_CONFIG_DIR", "");
    vi.stubEnv("CODEX_HOME", "");
    const claudeFile = join(temp, ".claude", "projects", toProjectSlug(root), "run.jsonl");
    const codexFile = join(temp, ".codex", "sessions", "run.jsonl");
    mkdirSync(dirname(claudeFile), { recursive: true });
    mkdirSync(dirname(codexFile), { recursive: true });
    writeFileSync(claudeFile, claudeLine(root));
    writeFileSync(codexFile, codexLines(root));
    expect(
      readWindowObservation({
        ...base,
        claude: { ...claude, transcriptPath: claudeFile },
      }).observation.humanPrompts,
    ).toBe(1);
    expect(
      readWindowObservation({
        ...base,
        codex: { ...codex, transcriptPath: codexFile },
      }).observation.humanPrompts,
    ).toBe(1);
  });

  it("記録元がない窓や開いた窓は件数を欠測のまま返す", () => {
    const { codex, claude } = fixture();
    for (const window of [
      base,
      { ...base, marks: { openedAt: [60] }, codex },
      { ...base, marks: { closedAt: [120] }, codex },
      { ...base, marks: { openedAt: [60] }, claude },
      { ...base, marks: { closedAt: [120] }, claude },
      { ...base, codex },
      { ...base, claude },
    ]) {
      const result = readWindowObservation(window);
      expect(result.observation.humanPrompts).toBeUndefined();
      expect(result.claudeEvents).toEqual([]);
      expect(result.hasMaterial).toBe(false);
    }
  });

  it("許可範囲外の参照や通常ファイル以外は読まない", () => {
    const { claude, codex, root, temp } = fixture();
    const outside = join(temp, "outside.jsonl");
    writeFileSync(outside, claudeLine(root));
    symlinkSync(outside, claude.transcriptPath);
    symlinkSync(outside, codex.transcriptPath);
    mkdirSync(join(dirname(claude.transcriptPath), "directory.jsonl"));
    mkdirSync(join(dirname(codex.transcriptPath), "directory.jsonl"));
    for (const window of [
      { ...base, claude },
      { ...base, codex },
      { ...base, claude: { ...claude, sessionId: "invalid/session" } },
      { ...base, claude: { ...claude, transcriptPath: outside } },
      { ...base, codex: { ...codex, transcriptPath: outside } },
      {
        ...base,
        claude: { ...claude, transcriptPath: join(dirname(claude.transcriptPath), "wrong.txt") },
      },
      {
        ...base,
        claude: {
          ...claude,
          transcriptPath: join(dirname(claude.transcriptPath), "directory.jsonl"),
        },
      },
      {
        ...base,
        codex: { ...codex, transcriptPath: join(dirname(codex.transcriptPath), "directory.jsonl") },
      },
    ]) {
      expect(readWindowObservation(window).hasMaterial).toBe(false);
    }
  });

  it("段階前の所見も手元と乾式送信で一致し、外部コマンドで送信しない", () => {
    const { claude, codex, root, temp } = fixture();
    const interrupt = JSON.stringify({
      type: "user",
      sessionId: claude.sessionId,
      cwd: root,
      timestamp: stamp,
      message: { content: [{ type: "text", text: "[Request interrupted by user]" }] },
    });
    const failure = JSON.stringify({
      type: "response_item",
      timestamp: stamp,
      payload: { type: "function_call_output", is_error: true },
    });
    writeFileSync(claude.transcriptPath, `${claudeLine(root)}\n${interrupt}`);
    writeFileSync(codex.transcriptPath, `${codexLines(root)}\n${failure}`);
    for (const [name, client, source] of [
      ["claude", "claude", claude],
      ["codex", "codex", codex],
      ["legacy", "", undefined],
      ["unmeasured", "", undefined],
    ] as const) {
      const marks = join(root, "tmp/closed-loop/marks", `w60-${name}`);
      mkdirSync(marks, { recursive: true });
      writeFileSync(join(marks, "openedAt"), "60\n");
      if (name === "legacy") writeFileSync(join(marks, "commitAt"), "80\n");
      writeFileSync(join(marks, "closedAt"), "120\n");
      if (source !== undefined) {
        writeFileSync(join(marks, client), `${source.sessionId}\n${source.transcriptPath}\n`);
      }
    }

    const bin = join(temp, "bin");
    const sideEffects = join(temp, "side-effects");
    mkdirSync(bin);
    writeFileSync(
      join(bin, "git"),
      `#!/bin/sh
case "$1:$2" in
  worktree:list) printf 'worktree %s\n' "$FIXTURE_ROOT" ;;
  remote:get-url) printf 'https://github.com/example/fixture.git\n' ;;
  rev-parse:--path-format=absolute) printf '%s/.git\n' "$FIXTURE_ROOT" ;;
  *) exec "$FIXTURE_GIT" "$@" ;;
esac
`,
      { mode: 0o755 },
    );
    for (const executable of ["gh", "claude"]) {
      writeFileSync(
        join(bin, executable),
        '#!/bin/sh\nprintf "side effect\\n" >> "$SIDE_EFFECTS"\nexit 1\n',
        { mode: 0o755 },
      );
    }
    const env = {
      ...process.env,
      FIXTURE_GIT: execFileSync("which", ["git"], { encoding: "utf8" }).trim(),
      FIXTURE_ROOT: root,
      SIDE_EFFECTS: sideEffects,
      PATH: [bin, process.env["PATH"]].join(":"),
    };
    const cwd = join(import.meta.dirname, "..", "..");
    const report = execFileSync(
      process.execPath,
      ["--import", "tsx", "scripts/closed-loop/index.ts"],
      {
        cwd,
        env,
        encoding: "utf8",
      },
    );
    const dryRun = execFileSync(
      process.execPath,
      ["--import", "tsx", "scripts/closed-loop/send/index.ts", "--dry-run", "--no-summary"],
      { cwd, env, encoding: "utf8" },
    );
    const observations = Array.from(
      dryRun.matchAll(/```yaml closed-loop\n[\s\S]*?\n```/g),
      ([block]) => parseObservation(block),
    );
    expect(observations.map((observation) => observation?.windowId)).toEqual([
      "w60-claude",
      "w60-codex",
      "w60-legacy",
    ]);
    expect(observations[0]).toMatchObject({ interrupts: 1 });
    expect(observations[1]).toMatchObject({ toolFailures: 1 });
    expect(dryRun).toContain("段階打刻なし・観測不足 1 件");
    for (const observation of observations) {
      if (observation === undefined) throw new Error("観測を読み戻せません");
      const client =
        observation.client === "codex"
          ? "Codex"
          : observation.windowId === "w60-claude"
            ? "Claude Code"
            : "出所未確認";
      expect(report).toContain(reportWindowObservation(observation, client));
    }
    expect(report).not.toContain(root);
    expect(report).not.toContain("手元だけの発話");
    expect(existsSync(sideEffects)).toBe(false);
    expect(existsSync(join(root, ".agents", "private"))).toBe(false);
  }, 15_000);
});
