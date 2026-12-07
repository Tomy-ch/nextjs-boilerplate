import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  checkParity,
  checkSkillEntryPoints,
  PARITY_EXCEPTIONS,
  type ParityException,
  type ParityFinding,
} from "./parity";

const exception = {
  kind: "skill",
  name: "claude-only",
  side: "claude",
  reason: "Claude 固有の操作を実行する",
  removeWhen: "Codex に同じ操作が実装されたとき",
} satisfies ParityException;

describe("checkParity", () => {
  it("両側の定義が揃えば違反を返さない", () => {
    expect(checkParity("skill", ["shared"], ["shared"], [])).toEqual([]);
    expect(checkParity("skill", [], [], [])).toEqual([]);
  });

  it("Claude と Codex の片側だけの定義をそれぞれ報告する", () => {
    expect(checkParity("skill", ["claude-only"], ["codex-only"], [])).toEqual([
      { kind: "skill", name: "claude-only", side: "claude", message: "対応する定義がありません" },
      { kind: "skill", name: "codex-only", side: "codex", message: "対応する定義がありません" },
    ]);
  });

  it("理由と解除条件を持つ片側の例外だけを許す", () => {
    expect(checkParity("skill", ["claude-only"], [], [exception])).toEqual([]);
    expect(checkParity("skill", ["claude-only"], [], [{ ...exception, reason: " " }])).toEqual([
      {
        kind: "skill",
        name: "claude-only",
        side: "claude",
        message: "例外の理由と解除条件が必要です",
      },
    ]);
    expect(checkParity("skill", ["claude-only"], [], [{ ...exception, removeWhen: " " }])).toEqual([
      {
        kind: "skill",
        name: "claude-only",
        side: "claude",
        message: "例外の理由と解除条件が必要です",
      },
    ]);
    const codexException = {
      ...exception,
      side: "codex",
      name: "codex-only",
    } satisfies ParityException;
    expect(checkParity("skill", [], ["codex-only"], [codexException])).toEqual([]);
    expect(checkParity("skill", ["codex-only"], ["codex-only"], [codexException])).toEqual([
      {
        kind: "skill",
        name: "codex-only",
        side: "codex",
        message: "例外の対象が消えたか、対応側が追加されました",
      },
    ]);
  });

  it("対応側の追加と例外対象の消滅を陳腐化として報告する", () => {
    const stale = {
      kind: "skill",
      name: "claude-only",
      side: "claude",
      message: "例外の対象が消えたか、対応側が追加されました",
    } satisfies ParityFinding;
    expect(checkParity("skill", ["claude-only"], ["claude-only"], [exception])).toEqual([stale]);
    expect(checkParity("skill", [], [], [exception])).toEqual([stale]);
    expect(checkParity("skill", [], ["claude-only"], [exception])).toEqual([
      stale,
      {
        kind: "skill",
        name: "claude-only",
        side: "codex",
        message: "対応する定義がありません",
      },
    ]);
  });

  it("重複例外を報告する", () => {
    expect(checkParity("skill", ["claude-only"], [], [exception, exception])).toEqual([
      { kind: "skill", name: "claude-only", side: "claude", message: "例外が重複しています" },
    ]);
  });

  it("エージェント定義も同じ名前で照合する", () => {
    expect(checkParity("agent", ["reviewer"], [], [exception])).toEqual([
      { kind: "agent", name: "reviewer", side: "claude", message: "対応する定義がありません" },
    ]);
  });
});

describe("PARITY_EXCEPTIONS", () => {
  it("例外の増減を明示的に審査する", () => {
    expect(PARITY_EXCEPTIONS).toHaveLength(3);
  });
});

describe("checkSkillEntryPoints", () => {
  it("ディレクトリだけが存在するスキルを報告する", () => {
    expect(
      checkSkillEntryPoints("codex", ["complete", "empty"], (name) => name === "complete"),
    ).toEqual([
      { kind: "skill", name: "empty", side: "codex", message: "`SKILL.md` がありません" },
    ]);
  });

  it("定義と同名のディレクトリをファイルとして数えない", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "skill-parity-"));
    try {
      fs.mkdirSync(path.join(root, ".claude/skills/shared"), { recursive: true });
      fs.mkdirSync(path.join(root, ".codex/skills/shared/SKILL.md"), { recursive: true });
      fs.mkdirSync(path.join(root, ".claude/agents"), { recursive: true });
      fs.mkdirSync(path.join(root, ".codex/agents/reviewer.toml"), { recursive: true });
      fs.writeFileSync(path.join(root, "AGENTS.md"), "# Agents\n");
      fs.writeFileSync(
        path.join(root, "AGENTS.ja.md"),
        "> **このファイルは [`AGENTS.md`](AGENTS.md) の日本語訳です。**\n\n# エージェント\n",
      );
      fs.writeFileSync(
        path.join(root, ".claude/skills/shared/SKILL.md"),
        "---\nname: shared\ndescription: Shared skill\nusage-class: situational\n---\n\n# Shared\n",
      );
      fs.writeFileSync(
        path.join(root, ".claude/skills/shared/SKILL.ja.md"),
        "> **このファイルは [`SKILL.md`](SKILL.md) の日本語訳です。**\n\n# 共通\n",
      );
      fs.writeFileSync(
        path.join(root, ".claude/agents/reviewer.md"),
        "---\nname: reviewer\ndescription: Review changes\n---\n\n# Reviewer\n",
      );
      expect(spawnSync("git", ["init", "-q"], { cwd: root }).status).toBe(0);

      const result = spawnSync(
        process.execPath,
        [
          "--import",
          import.meta.resolve("tsx"),
          fileURLToPath(new URL("./index.ts", import.meta.url)),
        ],
        { cwd: root, encoding: "utf8" },
      );

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(".codex/skills/shared");
      expect(result.stderr).toContain("[structure] `SKILL.md` がありません");
      expect(result.stderr).toContain(".claude/agents/reviewer");
      expect(result.stderr).toContain("[parity] 対応する定義がありません");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
