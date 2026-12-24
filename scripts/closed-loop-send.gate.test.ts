import { execFile, execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { describe, expect, it, onTestFinished } from "vitest";

import { toProjectSlug } from "./closed-loop/transcript";

const repo = path.resolve(import.meta.dirname, "..");
const tsx = import.meta.resolve("tsx");
const runAsync = promisify(execFile);
const timeout = 60_000;
const mockGh = `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const fixture = process.env.FIXTURE_831;
const file = (name) => path.join(fixture, name);
const args = process.argv.slice(2);
if (args[0] !== "api" || args[1] !== "--hostname" || args[2] !== "github.com") process.exit(99);
const state = JSON.parse(fs.readFileSync(file("remote.json"), "utf8"));
if (args.includes("GET")) {
  const prefix = "repos/example/mock-831/issues?state=all&sort=created&direction=asc&per_page=100&page=";
  const endpoint = args.at(-1);
  const page = Number(endpoint.slice(prefix.length));
  if (!endpoint.startsWith(prefix) || !Number.isSafeInteger(page) || page < 1) process.exit(99);
  fs.appendFileSync(file("lookups"), "GET " + page + "\\n");
  if (fs.existsSync(file("deny-get"))) {
    console.error("SECRET_TOKEN_AND_RAW_BODY");
    process.exit(1);
  }
  console.log(JSON.stringify(state.filter((issue) => !issue.hidden).slice((page - 1) * 100, page * 100)));
} else if (args.includes("POST")) {
  if (args.at(-1) !== "repos/example/mock-831/issues") process.exit(99);
  const data = JSON.parse(fs.readFileSync(0, "utf8"));
  if (!data.labels.includes("feedback")) process.exit(99);
  const id = /^\\[feedback\\] 開発の窓 (w[\\w-]+)/.exec(data.title)?.[1];
  fs.appendFileSync(file("posts"), id + "\\n");
  if (fs.existsSync(file("pause-post"))) {
    const end = Date.now() + 20_000;
    while (!fs.existsSync(file("release-post")) && Date.now() < end) {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
    if (!fs.existsSync(file("release-post"))) process.exit(1);
  }
  if (fs.existsSync(file("reject-" + id))) {
    process.stdout.write('HTTP/2 422 Unprocessable Entity\\r\\n\\r\\n{"message":"SECRET_TOKEN_AND_RAW_BODY"}');
    process.exit(1);
  }
  const number = state.length + 1;
  const hidden = fs.existsSync(file("hide-" + id));
  state.push({ number, title: data.title, body: data.body, labels: data.labels, hidden });
  fs.writeFileSync(file("remote.json"), JSON.stringify(state));
  if (fs.existsSync(file("break-index"))) fs.mkdirSync(file("main/.agents/private/closed-loop-sent.json"));
  if (hidden) {
    console.error("SECRET_TOKEN_AND_RAW_BODY");
    process.exit(1);
  }
  process.stdout.write("HTTP/2 201 Created\\r\\n\\r\\n" +
    JSON.stringify({ html_url: "https://github.com/example/mock-831/issues/" + number }));
} else {
  process.exit(99);
}
`;

const mockClaude = `#!/bin/sh
printf '%s\\n' "$@" >"$FIXTURE_831/model-args"
cat >"$FIXTURE_831/model-prompt"
[ ! -e "$FIXTURE_831/deny-model" ] || exit 1
printf '## 結果\\n作業を終えた。\\n\\n## 改善案\\n手順を短くする。\\n\\nkinds: skill\\n'
`;

function setup() {
  const root = mkdtempSync(path.join(tmpdir(), "closed-loop-send-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const main = path.join(root, "main");
  const extra = path.join(root, "second");
  const bin = path.join(root, "bin");
  const index = path.join(main, ".agents/private/closed-loop-sent.json");
  const failure = `${index}.failure`;
  mkdirSync(main);
  mkdirSync(bin);
  writeFileSync(path.join(root, "remote.json"), "[]");
  writeFileSync(path.join(bin, "gh"), mockGh, { mode: 0o700 });
  writeFileSync(path.join(bin, "claude"), mockClaude, { mode: 0o700 });
  writeFileSync(
    path.join(bin, "pnpm"),
    '#!/bin/sh\nshift 3\nprintf "%s\\n" "$*" >>"$FIXTURE_831/launches"\nexec "$TEST_NODE" --import "$TEST_TSX" scripts/closed-loop/send/index.ts "$@"\n',
    { mode: 0o700 },
  );
  const env = {
    ...process.env,
    FIXTURE_831: root,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    // 未指定だと git はメールの既定値を DNS で求め、応答が無い環境では期限まで戻らない。
    GIT_AUTHOR_NAME: "Fixture",
    GIT_AUTHOR_EMAIL: "fixture@example.com",
    GIT_COMMITTER_NAME: "Fixture",
    GIT_COMMITTER_EMAIL: "fixture@example.com",
    PATH: [bin, path.dirname(process.execPath), process.env["PATH"]].join(path.delimiter),
    TEST_NODE: process.execPath,
    TEST_TSX: tsx,
  };
  const gitVariables = execFileSync("git", ["rev-parse", "--local-env-vars"], { encoding: "utf8" })
    .trim()
    .split("\n");
  for (const key of gitVariables) Reflect.deleteProperty(env, key);

  function git(...args: string[]) {
    execFileSync("git", args, {
      cwd: main,
      env,
      stdio: "pipe",
      timeout: 5_000,
      killSignal: "SIGKILL",
    });
  }
  function copyScripts(cwd: string) {
    mkdirSync(path.join(cwd, "scripts"), { recursive: true });
    for (const name of ["closed-loop", "lib"]) {
      cpSync(path.join(repo, "scripts", name), path.join(cwd, "scripts", name), {
        recursive: true,
      });
    }
    mkdirSync(path.join(cwd, ".agents/closed-loop"), { recursive: true });
    copyFileSync(
      path.join(repo, ".agents/closed-loop/send.sh"),
      path.join(cwd, ".agents/closed-loop/send.sh"),
    );
  }
  function addWorktree() {
    git("commit", "--allow-empty", "-qm", "fixture");
    git("worktree", "add", "-q", "--detach", extra);
    copyScripts(extra);
    return extra;
  }
  function mark(id: string, cwd = main) {
    const dir = path.join(cwd, "tmp/closed-loop/marks", id);
    mkdirSync(dir, { recursive: true });
    for (const [name, stamp] of [
      ["openedAt", 100],
      ["implStartedAt", 110],
      ["closedAt", 120],
    ]) {
      writeFileSync(path.join(dir, String(name)), `${stamp}\n`);
    }
  }
  function converse(id: string, ...messages: object[]) {
    const cwd = realpathSync(main);
    const claudeHome = path.join(realpathSync(root), "claude");
    const transcript = path.join(claudeHome, "projects", toProjectSlug(cwd), `${id}.jsonl`);
    Object.assign(env, { CLAUDE_CONFIG_DIR: claudeHome });
    mkdirSync(path.dirname(transcript), { recursive: true });
    writeFileSync(
      transcript,
      messages
        .map((message) =>
          JSON.stringify({
            ...message,
            sessionId: "session-a",
            cwd,
            timestamp: "1970-01-01T00:01:50Z",
          }),
        )
        .join("\n"),
    );
    writeFileSync(
      path.join(main, "tmp/closed-loop/marks", id, "claude"),
      `session-a\n${transcript}\n`,
    );
  }
  function sender(cwd = main, ...args: string[]) {
    const result = spawnSync(
      process.execPath,
      ["--import", tsx, "scripts/closed-loop/send/index.ts", ...args],
      {
        cwd,
        env,
        encoding: "utf8",
        timeout: 5_000,
        killSignal: "SIGKILL",
      },
    );
    if (result.error) throw result.error;
    return result;
  }
  function hook(cwd = main) {
    const result = spawnSync("/bin/sh", [".agents/closed-loop/send.sh", "--hook"], {
      cwd,
      env,
      stdio: "ignore",
      timeout: 5_000,
      killSignal: "SIGKILL",
    });
    if (result.error) throw result.error;
    expect(result.status, "送出フックの終了コード").toBe(0);
  }
  function status(cwd = main) {
    const result = spawnSync("/bin/sh", [".agents/closed-loop/send.sh", "--status"], {
      cwd,
      env,
      encoding: "utf8",
      timeout: 5_000,
      killSignal: "SIGKILL",
    });
    if (result.error) throw result.error;
    expect(result.status, "送出診断の終了コード").toBe(0);
    return result.stdout;
  }
  function touch(name: string) {
    writeFileSync(path.join(root, name), "");
  }
  function lines(name: string): string[] {
    const file = path.join(root, name);
    return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n") : [];
  }
  function setRemote(value: unknown) {
    writeFileSync(path.join(root, "remote.json"), JSON.stringify(value));
  }
  function hasAttempt(id: string) {
    return existsSync(path.join(`${index}.attempts`, id));
  }

  git("init", "-q");
  git("remote", "add", "origin", "https://github.com/example/mock-831.git");
  copyScripts(main);
  return {
    root,
    main,
    env,
    index,
    failure,
    addWorktree,
    mark,
    converse,
    sender,
    hook,
    status,
    git,
    touch,
    lines,
    setRemote,
    hasAttempt,
  };
}

async function until(check: () => boolean) {
  for (let tries = 0; tries < 200; tries++) {
    if (check()) return;
    await delay(25);
  }
  expect(check()).toBe(true);
}

function waitForBackground(check: () => boolean, stage: string) {
  const deadline = performance.now() + 5_000;
  const sleeper = new Int32Array(new SharedArrayBuffer(4));
  while (!check()) {
    if (performance.now() >= deadline) throw new Error(`送出テストの待機期限: ${stage}`);
    Atomics.wait(sleeper, 0, 0, 25);
  }
}

describe("閉じた作業窓の送出と復旧", { timeout }, () => {
  it("作成後に索引保存が失敗しても Issue 番号を照合して復旧する", () => {
    const fixture = setup();
    fixture.mark("w1-test");
    fixture.touch("break-index");
    const first = fixture.sender();
    expect(first.status).toBe(1);
    expect(first.stderr).toContain("index-write");
    expect(fixture.hasAttempt("w1-test")).toBe(true);
    rmSync(fixture.index, { recursive: true });
    const second = fixture.sender();
    expect(second.status).toBe(0);
    expect(fixture.lines("posts")).toEqual(["w1-test"]);
    expect(JSON.parse(readFileSync(fixture.index, "utf8")).entries).toEqual([
      { windowId: "w1-test", issue: 1, sentAt: expect.any(Number) },
    ]);
    expect(fixture.hasAttempt("w1-test")).toBe(false);
  });

  it.each(["段階打刻あり", "段階打刻なし"])("%sの投稿結果が不明なら再起票せず復元する", (stage) => {
    const fixture = setup();
    fixture.mark("w1-late");
    const root = realpathSync(fixture.main);
    const claudeHome = path.join(root, "claude");
    const transcript = path.join(claudeHome, "projects", toProjectSlug(root), "run.jsonl");
    if (stage === "段階打刻なし") {
      Object.assign(fixture.env, { CLAUDE_CONFIG_DIR: claudeHome });
      const marks = path.join(root, "tmp/closed-loop/marks/w1-late");
      rmSync(path.join(marks, "implStartedAt"));
      mkdirSync(path.dirname(transcript), { recursive: true });
      writeFileSync(
        path.join(marks, "claude"),
        `session-a
${transcript}
`,
      );
      writeFileSync(
        transcript,
        JSON.stringify({
          type: "user",
          sessionId: "session-a",
          cwd: root,
          timestamp: "1970-01-01T00:01:50Z",
          message: { content: [{ type: "text", text: "[Request interrupted by user]" }] },
        }),
      );
    }
    fixture.touch("hide-w1-late");
    expect(fixture.sender().status).toBe(1);
    expect(fixture.hasAttempt("w1-late")).toBe(true);
    if (stage === "段階打刻なし") rmSync(transcript);
    expect(fixture.sender().status).toBe(1);
    expect(fixture.lines("posts")).toEqual(["w1-late"]);
    expect(fixture.sender(fixture.main, "--status").stdout).toContain("要確認: 1 件");
    const remote: Array<{ hidden: boolean }> = JSON.parse(
      readFileSync(path.join(fixture.root, "remote.json"), "utf8"),
    );
    fixture.setRemote(remote.map((issue) => ({ ...issue, hidden: false })));
    expect(fixture.sender().status).toBe(0);
    expect(fixture.hasAttempt("w1-late")).toBe(false);
    expect(fixture.lines("posts")).toEqual(["w1-late"]);
  });

  it("壊れた索引では既存の閉鎖済み Issue だけを復元し、他の窓を次回も保留する", () => {
    const fixture = setup();
    fixture.mark("w1-old");
    fixture.mark("w2-unknown");
    mkdirSync(path.dirname(fixture.index), { recursive: true });
    writeFileSync(fixture.index, "{bad");
    fixture.setRemote([
      {
        number: 51,
        title: "[feedback] 開発の窓 w1-old（1970-01-01）",
        body: null,
        state: "closed",
      },
    ]);
    expect(fixture.sender(fixture.main, "--status").stdout).toContain("索引破損");
    expect(fixture.sender().status).toBe(1);
    expect(fixture.sender().status).toBe(1);
    expect(fixture.lines("posts")).toEqual([]);
    expect(JSON.parse(readFileSync(fixture.index, "utf8")).entries).toEqual([
      { windowId: "w1-old", issue: 51, sentAt: expect.any(Number) },
    ]);
    expect(fixture.hasAttempt("w2-unknown")).toBe(true);
  });

  it("2 ページ目の既存 Issue を照合し、索引で別の窓に登録済みの番号は使わない", () => {
    const fixture = setup();
    fixture.mark("w1-occupied");
    fixture.mark("w2-page");
    mkdirSync(path.dirname(fixture.index), { recursive: true });
    writeFileSync(
      fixture.index,
      JSON.stringify({ entries: [{ windowId: "w9-old", issue: 101, sentAt: 1 }] }),
    );
    fixture.setRemote([
      ...Array.from({ length: 100 }, (_, i) => ({ number: i + 1, title: "無関係", body: null })),
      { number: 101, title: "[feedback] 開発の窓 w1-occupied", body: null },
      { number: 102, title: "[feedback] 開発の窓 w2-page", body: null },
    ]);
    expect(fixture.sender().status).toBe(1);
    expect(fixture.lines("lookups")).toEqual(["GET 1", "GET 2"]);
    expect(fixture.lines("posts")).toEqual([]);
    expect(JSON.parse(readFileSync(fixture.index, "utf8")).entries).toEqual([
      { windowId: "w9-old", issue: 101, sentAt: 1 },
      { windowId: "w2-page", issue: 102, sentAt: expect.any(Number) },
    ]);
  });

  it("認証や一覧取得に失敗したら起票せず、診断に生の出力を残さない", () => {
    const fixture = setup();
    fixture.mark("w1-auth");
    fixture.touch("deny-get");
    const result = fixture.sender();
    expect(result.status).toBe(1);
    expect(result.stdout + result.stderr).not.toContain("SECRET_TOKEN_AND_RAW_BODY");
    const status = fixture.sender(fixture.main, "--status");
    expect(status.stdout).toContain("lookup");
    expect(status.stdout).toContain("再試行候補: 1 件");
    expect(readFileSync(fixture.failure, "utf8")).toMatch(/^\d+ lookup\n$/);
    expect(fixture.lines("posts")).toEqual([]);
  });

  it("確定した拒否は再試行でき、同じ実行中の後続窓にも送出が進む", () => {
    const fixture = setup();
    fixture.mark("w1-rejected");
    fixture.mark("w2-success");
    fixture.touch("reject-w1-rejected");
    const result = fixture.sender();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("create-rejected");
    expect(result.stdout + result.stderr).not.toContain("SECRET_TOKEN_AND_RAW_BODY");
    expect(fixture.hasAttempt("w1-rejected")).toBe(false);
    expect(fixture.lines("posts")).toEqual(["w1-rejected", "w2-success"]);
    rmSync(path.join(fixture.root, "reject-w1-rejected"));
    expect(fixture.sender().status).toBe(0);
    expect(fixture.lines("posts")).toEqual(["w1-rejected", "w2-success", "w1-rejected"]);
  });

  it("フックは通信を待たず、別 worktree の同時起動も一つの共有ロックで排他する", () => {
    const fixture = setup();
    const second = fixture.addWorktree();
    fixture.mark("w1-concurrent");
    fixture.mark("w1-concurrent", second);
    fixture.mark("w2-other", second);
    fixture.touch("pause-post");
    try {
      fixture.git("config", "--local", "closedLoop.autoSend", "true");
      fixture.hook();
      waitForBackground(() => fixture.lines("posts").length === 1, "最初の POST");
      expect(fixture.hasAttempt("w1-concurrent")).toBe(true);
      const busy = fixture.sender(second);
      expect(busy.status).toBe(0);
      expect(busy.stdout).toContain("別の処理");
      expect(fixture.lines("posts")).toEqual(["w1-concurrent"]);
    } finally {
      fixture.touch("release-post");
      waitForBackground(() => !existsSync(`${fixture.index}.lock`), "共有ロックの解放");
    }
    expect(fixture.sender(second).status).toBe(0);
    expect(fixture.lines("posts")).toEqual(["w1-concurrent", "w2-other"]);
  });

  it("期限を過ぎても生存中のロックを奪わない", () => {
    const fixture = setup();
    fixture.mark("w1-lock");
    const lock = `${fixture.index}.lock`;
    mkdirSync(lock, { recursive: true });
    writeFileSync(path.join(lock, "owner"), `${process.pid}:fixture`);
    utimesSync(lock, 100, 100);
    expect(fixture.sender().stdout).toContain("別の処理");
    expect(fixture.lines("posts")).toEqual([]);
    expect(readFileSync(path.join(lock, "owner"), "utf8")).toBe(`${process.pid}:fixture`);
  });

  it.each(["2147483647:dead", ""])("ロック回収者が停止した後も次回送出を続けられる", (owner) => {
    const fixture = setup();
    fixture.mark("w1-reclaim");
    const lock = `${fixture.index}.lock`;
    const guard = `${lock}.reclaim`;
    mkdirSync(lock, { recursive: true });
    mkdirSync(guard);
    writeFileSync(path.join(guard, "2147483647:dead"), "");
    writeFileSync(path.join(lock, "owner"), owner);
    utimesSync(lock, 100, 100);
    expect(fixture.sender().status).toBe(0);
    expect(fixture.lines("posts")).toEqual(["w1-reclaim"]);
    expect(existsSync(guard)).toBe(false);
  });

  it("dry-run と診断は通信せず、送出状態を更新しない", () => {
    const fixture = setup();
    fixture.mark("w1-dry");
    const privateDir = path.dirname(fixture.index);
    mkdirSync(privateDir, { recursive: true });
    const index = '{"entries":[]}';
    writeFileSync(fixture.index, index);
    const status = fixture.sender(fixture.main, "--status");
    expect(status.status).toBe(0);
    expect(status.stdout).toContain("未送出候補: 1 件");
    expect(fixture.sender(fixture.main, "--dry-run").stdout).toContain("w1-dry");
    expect(readFileSync(fixture.index, "utf8")).toBe(index);
    expect(readdirSync(privateDir)).toEqual(["closed-loop-sent.json"]);
    expect(fixture.lines("lookups")).toEqual([]);
    expect(fixture.lines("posts")).toEqual([]);
  });

  describe("会話の読解", () => {
    const said = "この作業を最後まで進めてください";
    const talk = [
      { type: "user", message: { content: said } },
      {
        type: "assistant",
        message: {
          content: ["known", "private-skill"].map((skill) => ({
            type: "tool_use",
            name: "Skill",
            input: { skill },
          })),
        },
      },
    ];
    const read = (root: string, name: string) => readFileSync(path.join(root, name), "utf8");

    it("引数なしの送出で、読解・分類・使ったスキルを載せ、発話は載せない", () => {
      const fixture = setup();
      const skill = path.join(fixture.main, ".claude/skills/known");
      mkdirSync(skill, { recursive: true });
      writeFileSync(path.join(skill, "SKILL.md"), "");
      fixture.git("add", ".claude/skills");
      fixture.git(
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=fixture@example.com",
        "commit",
        "-qm",
        "fixture",
      );
      fixture.mark("w1-read");
      fixture.converse("w1-read", ...talk);

      expect(fixture.sender().status).toBe(0);

      const [issue]: Array<{ labels: string[]; body: string }> = JSON.parse(
        read(fixture.root, "remote.json"),
      );
      expect(issue?.labels).toEqual(["feedback", "feedback/skill"]);
      expect(issue?.body).toContain("## 結果\n\n作業を終えた。");
      expect(issue?.body).toContain("## 改善案\n\n手順を短くする。");
      expect(issue?.body).toContain("- スキル: known 1 回\n");
      expect(issue?.body).not.toContain("private-skill");
      expect(issue?.body).not.toContain(said);
      expect(read(fixture.root, "model-prompt")).toContain(`- \`スキルの前後\`\n  > ${said}`);
      expect(read(fixture.root, "model-args")).not.toContain(said);
      expect(read(fixture.root, "model-args")).toContain("--tools\n\n");
    });

    it("モデルが失敗したら、発話を載せずに集計だけを送る", () => {
      const fixture = setup();
      fixture.mark("w1-failed");
      fixture.converse("w1-failed", ...talk);
      fixture.touch("deny-model");

      expect(fixture.sender().status).toBe(0);

      const [issue]: Array<{ labels: string[]; body: string }> = JSON.parse(
        read(fixture.root, "remote.json"),
      );
      expect(issue?.labels).toEqual(["feedback"]);
      expect(issue?.body).toContain("モデルを呼べなかった");
      expect(issue?.body).not.toContain(said);
    });

    it("--no-summary ではモデルを呼ばない", () => {
      const fixture = setup();
      fixture.mark("w1-skip");
      fixture.converse("w1-skip", ...talk);

      expect(fixture.sender(fixture.main, "--no-summary").status).toBe(0);
      expect(existsSync(path.join(fixture.root, "model-args"))).toBe(false);
      expect(fixture.lines("posts")).toEqual(["w1-skip"]);
    });
  });

  // boilerplate-only:begin
  it("テンプレートの配布元のクローンだけが既定で有効になり、明示した無効を優先する", () => {
    const fixture = setup();
    for (const [origin, expected] of [
      ["git@github.com:Tomy-ch/nextjs-boilerplate.git", "有効"],
      ["https://github.com/Tomy-ch/nextjs-boilerplate.git", "有効"],
      ["https://github.com/example/nextjs-boilerplate.git", "無効"],
      ["https://example.com/Tomy-ch/nextjs-boilerplate.git", "無効"],
    ] as const) {
      fixture.git("remote", "set-url", "origin", origin);
      expect(fixture.status(), origin).toContain(`自動送出: ${expected}`);
    }

    fixture.git("remote", "set-url", "origin", "git@github.com:Tomy-ch/nextjs-boilerplate.git");
    fixture.git("config", "--local", "closedLoop.autoSend", "false");
    expect(fixture.status()).toContain("自動送出: 無効");
  });
  // boilerplate-only:end

  it("有効と設定したクローンだけがフックから送出する", () => {
    const fixture = setup();
    const second = fixture.addWorktree();
    fixture.mark("w1-config", second);
    for (const value of [undefined, "false", "invalid"]) {
      if (value !== undefined) fixture.git("config", "--local", "closedLoop.autoSend", value);
      const status = fixture.status(second);
      expect(status).toContain("自動送出: 無効");
      expect(status).toContain("未送出候補: 1 件");
      fixture.hook(second);
    }

    fixture.git("config", "--local", "closedLoop.autoSend", "true");
    expect(fixture.status(second)).toContain("自動送出: 有効");
    fixture.hook(second);
    waitForBackground(() => fixture.lines("posts").length === 1, "有効化後の POST");
    waitForBackground(() => !existsSync(`${fixture.index}.lock`), "共有ロックの解放");
    expect(fixture.lines("posts")).toEqual(["w1-config"]);
    expect(fixture.lines("launches").filter((args) => args === "--background")).toHaveLength(1);
  });

  it("依存が無いフックは正常終了し、固定の診断だけを残す", async () => {
    const fixture = setup();
    fixture.git("config", "--local", "closedLoop.autoSend", "true");
    const bin = path.join(fixture.root, "minimal");
    mkdirSync(bin);
    for (const tool of ["dirname", "mkdir", "date", "git", "mv"]) {
      const target = execFileSync("sh", ["-c", 'command -v "$1"', "sh", tool], {
        encoding: "utf8",
      }).trim();
      symlinkSync(target, path.join(bin, tool));
    }
    const result = await runAsync("/bin/sh", [".agents/closed-loop/send.sh", "--hook"], {
      cwd: fixture.main,
      env: { ...fixture.env, PATH: bin },
      timeout: 5_000,
    });
    expect(result.stdout + result.stderr).toBe("");
    const file = path.join(fixture.main, "tmp/closed-loop/send-launch-failure");
    await until(() => existsSync(file));
    expect(readFileSync(file, "utf8")).toMatch(/^\d+ dependency\n$/);
    writeFileSync(file, "123 dependency SECRET_TOKEN_AND_RAW_BODY\n");
    const status = await runAsync("/bin/sh", [".agents/closed-loop/send.sh", "--status"], {
      cwd: fixture.main,
      env: { ...fixture.env, PATH: bin },
      timeout: 5_000,
    });
    expect(status.stdout).toContain("未送出: 不明");
    expect(status.stdout + status.stderr).not.toContain("SECRET_TOKEN_AND_RAW_BODY");
    expect(fixture.lines("posts")).toEqual([]);
  });
});
