// 対応表が指す文書の実在を見るゲート。
//
// 表の**不完全さは欠陥ではない** —— エントリの無いパスは何も出さず、いつもの索引読解に落ちる。
// 欠陥なのは**間違ったエントリ**だけで、指し先が消えた表は、読み手に「これで足りた」と
// 判断させたうえで何も渡さない。だから見るのは実在と形だけにする。

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

const REPOSITORY_ROOT = path.resolve(import.meta.dirname, "..");
const ROUTES_PATH = ".agents/doc-router/routes.conf";
const CODEX_HOOKS_PATH = path.join(REPOSITORY_ROOT, ".codex/hooks.json");
const ROUTER_PATH = path.join(REPOSITORY_ROOT, ".agents/doc-router/route.sh");
const HOOK_TIMEOUT_MS = 60_000;

type HookConfig = {
  readonly hooks: {
    readonly PreToolUse?: readonly {
      readonly matcher: string;
      readonly hooks: readonly { readonly type: string; readonly command: string }[];
    }[];
  };
};

function codexCommand(): string {
  const config: HookConfig = JSON.parse(readFileSync(CODEX_HOOKS_PATH, "utf8"));
  const groups = (config.hooks.PreToolUse ?? []).filter(
    ({ matcher }) => matcher === "^apply_patch$",
  );
  expect(groups).toHaveLength(1);
  const hooks = groups[0]?.hooks;
  expect(hooks).toHaveLength(1);
  const hook = hooks?.[0];
  expect(hook?.type).toBe("command");
  if (!hook) throw new Error("apply_patch 用のフックがありません");
  return hook.command;
}

function runCodexHook(input: string, cwd = REPOSITORY_ROOT): string {
  const env = { ...process.env };
  const gitVariables = execFileSync("git", ["rev-parse", "--local-env-vars"], {
    encoding: "utf8",
  })
    .trim()
    .split("\n");
  for (const variable of gitVariables) delete env[variable];
  return execFileSync("sh", ["-c", codexCommand()], {
    cwd,
    env,
    input,
    encoding: "utf8",
    timeout: HOOK_TIMEOUT_MS,
  });
}

function patchPayload(...files: string[]): string {
  return JSON.stringify({
    hook_event_name: "PreToolUse",
    tool_name: "apply_patch",
    tool_input: { command: ["*** Begin Patch", ...files, "*** End Patch"].join("\n") },
  });
}

type Route = {
  readonly line: number;
  readonly pattern: string;
  readonly doc: string;
  readonly why: string;
};

function parseRoutes(): readonly Route[] {
  return readFileSync(path.join(REPOSITORY_ROOT, ROUTES_PATH), "utf8")
    .split("\n")
    .flatMap((raw, index) => {
      const line = raw.trim();

      if (line === "" || line.startsWith("#")) {
        return [];
      }

      const [pattern, rest] = [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)];
      const hash = rest.indexOf("#");

      return [
        {
          line: index + 1,
          pattern: pattern.trim(),
          doc: (hash < 0 ? rest : rest.slice(0, hash)).trim(),
          why: hash < 0 ? "" : rest.slice(hash + 1).trim(),
        },
      ];
    });
}

describe("doc-router の対応表", () => {
  const routes = parseRoutes();

  // ----- 正常系 -----
  it("エントリを 1 件以上持つ", () => {
    expect(routes.length).toBeGreaterThan(0);
  });

  it("指し先の文書がすべて実在する", () => {
    const missing = routes.filter((route) => !existsSync(path.join(REPOSITORY_ROOT, route.doc)));

    expect(missing.map((route) => `${ROUTES_PATH}:${route.line} → ${route.doc}`)).toEqual([]);
  });

  it("エントリごとに、なぜその文書かを持つ", () => {
    const bare = routes.filter((route) => route.why === "");

    expect(bare.map((route) => `${ROUTES_PATH}:${route.line} → ${route.pattern}`)).toEqual([]);
  });

  // ----- 異常系 -----
  it("最近接の README を行き先にしない", () => {
    // 上へ辿れば導出できるものを表に書くと、表と木の 2 つが同じ問いに答え、片方だけが古くなる。
    const nearest = routes.filter(
      (route) => route.doc.startsWith("src/") && route.doc.endsWith("README.md"),
    );

    expect(nearest.map((route) => `${ROUTES_PATH}:${route.line}`)).toEqual([]);
  });

  it("同じ glob と文書の組を 2 度宣言しない", () => {
    const seen = new Map<string, number>();
    const duplicated: string[] = [];

    for (const route of routes) {
      const key = `${route.pattern} = ${route.doc}`;

      if (seen.has(key)) {
        duplicated.push(`${ROUTES_PATH}:${route.line} と :${seen.get(key)}`);
      }

      seen.set(key, route.line);
    }

    expect(duplicated).toEqual([]);
  });
});

describe.skipIf(!existsSync(path.dirname(CODEX_HOOKS_PATH)))("Codex の編集前の文書案内", () => {
  it(
    "設定済みコマンドで編集対象すべての文書を案内する",
    () => {
      const stdout = runCodexHook(
        patchPayload(
          `*** Update File: ${path.join(REPOSITORY_ROOT, "src/proxy.ts")}`,
          `*** Add File: ${path.join(REPOSITORY_ROOT, "src/unmatched-doc-router-example.ts")}`,
          `*** Add File: ${path.join(REPOSITORY_ROOT, ".github/workflows/graphify.yaml")}`,
          `*** Delete File: ${path.join(REPOSITORY_ROOT, "src/app/doc-router-example/route.ts")}`,
        ),
        import.meta.dirname,
      );
      const result: unknown = JSON.parse(stdout);
      expect(result).toEqual({
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          additionalContext: expect.stringContaining("編集する前に"),
        },
      });
      expect(stdout).toContain("src/proxy.ts → docs/adr/0022-middleware-policy.md");
      expect(stdout).toContain(
        ".github/workflows/graphify.yaml → docs/adr/0072-ci-configuration.md",
      );
      expect(stdout).toContain(
        "src/app/doc-router-example/route.ts → docs/adr/0037-bff-api-integration.md",
      );
      expect(stdout).not.toContain("unmatched-doc-router-example.ts");
    },
    HOOK_TIMEOUT_MS,
  );

  it.each([
    ["対応表に対象がない場合", patchPayload("*** Add File: src/unmatched-doc-router-example.ts")],
    ["JSON が壊れている場合", patchPayload("*** Update File: src/proxy.ts").slice(0, -1)],
  ])(
    "%sは案内を出さず正常終了する",
    (_label, input) => {
      expect(runCodexHook(input)).toBe("");
    },
    HOOK_TIMEOUT_MS,
  );

  it(
    "Node がなければ案内を出さず正常終了する",
    () => {
      const searchPath = mkdtempSync(path.join(tmpdir(), "doc-router-path-"));
      try {
        for (const tool of ["git", "dirname", "sh", "cat", "sed", "tr"]) {
          const executable = execFileSync("sh", ["-c", 'command -v "$1"', "sh", tool], {
            encoding: "utf8",
          }).trim();
          symlinkSync(executable, path.join(searchPath, tool));
        }
        const stdout = execFileSync("/bin/sh", ["-c", codexCommand()], {
          cwd: REPOSITORY_ROOT,
          env: { NODE_ENV: "test", PATH: searchPath },
          input: patchPayload("*** Update File: src/proxy.ts"),
          encoding: "utf8",
          timeout: HOOK_TIMEOUT_MS,
        });
        expect(stdout).toBe("");
      } finally {
        rmSync(searchPath, { recursive: true, force: true });
      }
    },
    HOOK_TIMEOUT_MS,
  );
});

describe("Claude の編集前の文書案内", () => {
  it(
    "Claude のファイル入力で既存の案内を返す",
    () => {
      const stdout = execFileSync("sh", [ROUTER_PATH, "--hook"], {
        cwd: REPOSITORY_ROOT,
        input: JSON.stringify({ tool_input: { file_path: "src/proxy.ts" } }),
        encoding: "utf8",
        timeout: HOOK_TIMEOUT_MS,
      });
      expect(stdout).toContain("src/proxy.ts → docs/adr/0022-middleware-policy.md");
    },
    HOOK_TIMEOUT_MS,
  );
});
