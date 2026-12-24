import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it, onTestFinished } from "vitest";

import { INTEGRATION_LABEL } from "../../closed-loop/integration";
import { FINDING_KINDS, KIND_LABEL_PREFIX } from "../../closed-loop/summarize";
import { listFilesRecursive, readUtf8File, toRelativePath } from "../lib/file-utils";
import { stripMarkers } from "../lib/markers";
import { ROOT_DIR } from "../lib/runtime";
import {
  BINARY_EXTENSIONS,
  BOILERPLATE_ONLY_MARKER,
  EXCLUDED_DIRECTORIES,
  EXCLUDED_PATH_PREFIXES,
  SELF_DESTRUCT_PATHS,
} from "./manifest";
import { isStripTarget } from "./strip-target";

const exists = (relativePath: string): boolean => fs.existsSync(path.join(ROOT_DIR, relativePath));

const isDirectory = (relativePath: string): boolean =>
  exists(relativePath) && fs.statSync(path.join(ROOT_DIR, relativePath)).isDirectory();

/** 剥がしが走査するのと同じ範囲のファイル。判定は本番と同じものを通す。 */
function scanTargets(): string[] {
  return listFilesRecursive(ROOT_DIR, { excludedDirectories: EXCLUDED_DIRECTORIES })
    .map((filePath) => toRelativePath(filePath).split(path.sep).join("/"))
    .filter((relativePath) =>
      isStripTarget(relativePath, BINARY_EXTENSIONS, EXCLUDED_PATH_PREFIXES),
    );
}

/** Closed-loop の入口・起動元・ラベル・案内を、1 つの木から読み取る。 */
function closedLoopSurface(read: (relativePath: string) => string) {
  const labels: Array<{ name: string }> = JSON.parse(read(".github/settings/labels.json"));
  const guide = (relativePath: string) => {
    const text = read(relativePath);

    return {
      targets: [
        ...new Set([...text.matchAll(/make (closed-loop-[a-z-]+)/g)].map(([, target]) => target)),
      ].sort(),
      enables: text.includes("git config --local closedLoop.autoSend true"),
      disables: text.includes("git config --local closedLoop.autoSend false"),
    };
  };

  return {
    included: read("Makefile").includes("include .makefiles/agents/closed-loop.mk"),
    targets: [
      ...read(".makefiles/agents/closed-loop.mk").matchAll(/^(closed-loop-[a-z-]+):/gm),
    ].map(([, target]) => target),
    hooks: [".claude/settings.json", ".codex/hooks.json"].map(
      (file) => read(file).match(/closed-loop\/send\.sh\\" --hook/g)?.length,
    ),
    weekly: read(".github/workflows/closed-loop-weekly.yaml").match(
      /pnpm exec tsx scripts\/closed-loop\/weekly(?: --[a-z]+)*/g,
    ),
    labels: labels
      .map(({ name }) => name)
      .filter((name) => name.startsWith("feedback"))
      .sort(),
    guides: ["docs/get-started/setup-repository.md", "docs/get-started/setup-repository.ja.md"].map(
      guide,
    ),
  };
}

// リポジトリ全体を走査するため、既定の 5 秒では足りない。全量を並列で回すと取り合いでさらに伸び、
// 走査の遅さがそのまま赤になる（`docs/testing-conventions.md#gates-that-scan-the-whole-repository`）。
const TIMEOUT_MS = 300_000;

describe("EXCLUDED_DIRECTORIES", () => {
  // ----- 正常系 -----
  it("すべて区切りを含まないディレクトリ名である", () => {
    // 走査は `excludedDirectories.has(entry.name)` で**名前を完全一致**させる。区切りを
    // 含む要素は一度も一致せず、除外が無言で効かないまま走査が生成物の配下へ降りる。
    expect([...EXCLUDED_DIRECTORIES].filter((name) => name.includes("/"))).toEqual([]);
  });
});

describe("EXCLUDED_PATH_PREFIXES", () => {
  // ----- 正常系 -----
  it("すべて区切りで終わる", () => {
    expect(EXCLUDED_PATH_PREFIXES.filter((prefix) => !prefix.endsWith("/"))).toEqual([]);
  });

  it("外した区画を自消滅でも消す", () => {
    const uncovered = EXCLUDED_PATH_PREFIXES.filter(
      (prefix) => !SELF_DESTRUCT_PATHS.includes(prefix.replace(/\/$/, "")),
    );

    expect(uncovered).toEqual([]);
  });
});

describe("SELF_DESTRUCT_PATHS", () => {
  // ----- 正常系 -----
  it("宣言したパスがすべて実在する", () => {
    expect(SELF_DESTRUCT_PATHS.filter((target) => !exists(target))).toEqual([]);
  });

  it("ファイルとして挙げた文書に日本語訳があれば、訳も一緒に消す（ディレクトリの宣言は中身ごと消えるので見ない）", () => {
    const orphanedMirrors = SELF_DESTRUCT_PATHS.filter((target) => target.endsWith(".md"))
      .map((target) => target.replace(/\.md$/, ".ja.md"))
      .filter((mirror) => exists(mirror) && !SELF_DESTRUCT_PATHS.includes(mirror));

    expect(orphanedMirrors).toEqual([]);
  });

  it("剥がしの道具自身を含む", () => {
    expect(SELF_DESTRUCT_PATHS).toContain("scripts/setup/remove-boilerplate-only");
  });

  it("剥がし後の CI に剥がしの起動が残らない", () => {
    const workflows = listFilesRecursive(path.join(ROOT_DIR, ".github/workflows"))
      .map((filePath) => toRelativePath(filePath).split(path.sep).join("/"))
      .filter((relativePath) => relativePath.endsWith(".yaml"));
    const remaining = workflows.filter(
      (relativePath) => !SELF_DESTRUCT_PATHS.includes(relativePath),
    );
    const dangling = remaining.filter((relativePath) => {
      const source = fs.readFileSync(path.join(ROOT_DIR, relativePath), "utf8");
      const { content } = stripMarkers(source, BOILERPLATE_ONLY_MARKER);
      return /scripts\/setup\/remove-boilerplate-only|make setup-remove-boilerplate-only/.test(
        content,
      );
    });
    expect(dangling).toEqual([]);
  });

  // 見るのはリテラルの言及だけで、TypeScript の import グラフは辿らない。捕まえたいのは
  // 「`pnpm exec tsx scripts/<区画>` で起動される区画」であり、その起動は Makefile か workflow の
  // 文字列として必ず現れる。相対 import しか経路を持たない区画は、この検査には載らない。
  it(
    "消える検査だけが呼ぶ scripts の区画を、道具ごと消す",
    () => {
      const covered = (relativePath: string): boolean =>
        SELF_DESTRUCT_PATHS.some(
          (target) => relativePath === target || relativePath.startsWith(`${target}/`),
        );
      const referrers = new Map<string, string[]>();

      for (const relativePath of scanTargets()) {
        for (const [, area] of (readUtf8File(path.join(ROOT_DIR, relativePath)) ?? "").matchAll(
          /scripts\/([a-z0-9][a-z0-9-]*)/g,
        )) {
          const key = `scripts/${area}`;

          // 区画そのものと、その中からの言及は数えない。中だけで閉じた参照は「誰が要るか」を
          // 答えないので、これを数えると消してよい区画が消せなくなる。
          if (relativePath.startsWith(`${key}/`) || !isDirectory(key)) {
            continue;
          }

          referrers.set(key, [...(referrers.get(key) ?? []), relativePath]);
        }
      }

      expect(
        [...referrers]
          .filter(([area, from]) => !covered(area) && from.every(covered))
          .map(([area]) => area),
      ).toEqual([]);
    },
    TIMEOUT_MS,
  );

  it("スキャナ撤去の宣言は、剥がした後に自消滅で消える文書を指さない", () => {
    const manifest = fs.readFileSync(
      path.join(ROOT_DIR, "scripts/setup/remove-licensed-scanners/scanner-manifest.ts"),
      "utf8",
    );
    const { content } = stripMarkers(manifest, BOILERPLATE_ONLY_MARKER);

    expect(SELF_DESTRUCT_PATHS.filter((target) => content.includes(`"${target}`))).toEqual([]);
  });

  it("共有機構は消さない", () => {
    const shared = "scripts/setup/lib/markers.ts";

    expect(SELF_DESTRUCT_PATHS.some((target) => shared.startsWith(target))).toBe(false);
  });
});

describe("BOILERPLATE_ONLY_MARKER", () => {
  // ----- 正常系 -----
  // サンプル側の定数を import せず literal で持つ。`remove-sample/` はサンプル破棄で消えるため、
  // テンプレートから作って破棄を先に走らせた側でこのテストが解決不能な import で落ちる。
  it("サンプル破棄とは別の族を指す", () => {
    expect(BOILERPLATE_ONLY_MARKER).not.toBe("sample");
  });

  it.each([
    ["剥がす前", (content: string) => content],
    ["剥がした後", (content: string) => stripMarkers(content, BOILERPLATE_ONLY_MARKER).content],
  ])("%sの Closed-loop の入口・フック・週次ジョブ・ラベル・案内が揃っている", (_, transform) => {
    const guide = {
      targets: [
        "closed-loop-report",
        "closed-loop-send-dry",
        "closed-loop-send-status",
        "closed-loop-weekly",
      ],
      enables: true,
      disables: true,
    };

    expect(
      closedLoopSurface((relativePath) =>
        transform(fs.readFileSync(path.join(ROOT_DIR, relativePath), "utf8")),
      ),
    ).toEqual({
      included: true,
      targets: [
        "closed-loop-report",
        "closed-loop-send",
        "closed-loop-send-dry",
        "closed-loop-send-status",
        "closed-loop-weekly",
        "closed-loop-weekly-consolidate",
      ],
      hooks: [1, 1],
      weekly: ["pnpm exec tsx scripts/closed-loop/weekly"],
      labels: [
        "feedback",
        INTEGRATION_LABEL,
        ...FINDING_KINDS.map((kind) => `${KIND_LABEL_PREFIX}${kind}`),
      ].sort(),
      guides: [guide, guide],
    });
  });

  it("剥がした Makefile に Closed-loop の読み取り入口が残る", () => {
    const dir = fs.mkdtempSync(path.join(tmpdir(), "closed-loop-make-"));
    onTestFinished(() => fs.rmSync(dir, { recursive: true, force: true }));
    const source = fs.readFileSync(path.join(ROOT_DIR, "Makefile"), "utf8");
    const stripped = path.join(dir, "Makefile");
    fs.writeFileSync(stripped, stripMarkers(source, BOILERPLATE_ONLY_MARKER).content);
    const targets = [
      "closed-loop-report",
      "closed-loop-send-dry",
      "closed-loop-send-status",
      "closed-loop-weekly",
    ];
    const output = execFileSync(
      "make",
      ["--no-print-directory", "-n", "-f", stripped, ...targets],
      {
        cwd: ROOT_DIR,
        encoding: "utf8",
      },
    );
    expect(
      output
        .trim()
        .split("\n")
        .map((line) => line.trim()),
    ).toEqual([
      "pnpm exec tsx scripts/closed-loop",
      "pnpm exec tsx scripts/closed-loop/send --dry-run",
      "sh .agents/closed-loop/send.sh --status",
      "pnpm exec tsx scripts/closed-loop/weekly $ARGS",
    ]);
  });

  it(
    "リポジトリ全体でマーカーの対応が取れている",
    () => {
      const broken = scanTargets().filter((relativePath) => {
        const content = readUtf8File(path.join(ROOT_DIR, relativePath));

        if (content === null) {
          return false;
        }

        try {
          stripMarkers(content, BOILERPLATE_ONLY_MARKER);

          return false;
        } catch {
          return true;
        }
      });

      expect(broken).toEqual([]);
    },
    TIMEOUT_MS,
  );
});
