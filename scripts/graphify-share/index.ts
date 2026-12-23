import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { errorMessage } from "../lib/error-message.js";
import { resolveGraphifyBranch } from "./resolve-branch.js";

const output = "graphify-out";

try {
  const args = process.argv.slice(2);
  const seed = args.length === 1 && args[0] === "--seed";
  if (args.length > 0 && !seed) throw new Error("使用できる引数は --seed のみです");

  const gh = (command: string[]) => execFileSync("gh", command, { encoding: "utf8" }).trim();
  /**
   * Git の作業ブランチ情報を取得します。
   *
   * @param command - Git に渡す引数
   * @returns 前後の空白を除いた標準出力
   * @throws Git の実行に失敗した場合
   */
  const git = (command: string[]) => execFileSync("git", command, { encoding: "utf8" }).trim();
  const branch = seed
    ? process.env["GITHUB_REF_NAME"]
    : (process.env["GRAPHIFY_BRANCH"] ??
      resolveGraphifyBranch(
        git(["branch", "--show-current"]),
        (head) =>
          gh([
            "pr",
            "list",
            "--head",
            head,
            "--state",
            "open",
            "--limit",
            "100",
            "--json",
            "baseRefName,isCrossRepository",
            "--jq",
            ".[] | select(.isCrossRepository == false) | .baseRefName",
          ])
            .split("\n")
            .filter(Boolean),
        (head) => {
          const ref = `refs/heads/${head}`;
          const prefix = `${ref}\trefs/remotes/origin/`;
          const upstream = git(["for-each-ref", "--format=%(refname)%09%(upstream)", ref])
            .split("\n")
            .find((line) => line.startsWith(prefix));
          return upstream?.slice(prefix.length) ?? "";
        },
      ));
  if (!branch) throw new Error("対象ブランチを確認できません");

  const runId = gh([
    "run",
    "list",
    "--workflow",
    "graphify.yaml",
    "--branch",
    branch,
    "--status",
    "success",
    "--limit",
    "1",
    "--json",
    "databaseId",
    "--jq",
    ".[0].databaseId // empty",
  ]);

  if (runId && !/^\d+$/.test(runId)) throw new Error("共有グラフの実行 ID が不正です");

  const artifactId = runId
    ? gh([
        "api",
        `repos/{owner}/{repo}/actions/runs/${runId}/artifacts`,
        "--jq",
        '.artifacts[] | select(.name == "graphify" and (.expired | not)) | .id',
      ])
    : "";
  if (artifactId && !/^\d+$/.test(artifactId)) throw new Error("共有グラフの成果物 ID が不正です");

  if (!artifactId && seed) {
    console.log("公開済みのグラフが見つからないため、新規に生成します。");
  } else {
    if (!artifactId)
      throw new Error(
        `${branch} に取得できる共有グラフがありません。Actions で再生成してください。`,
      );

    mkdirSync(output, { recursive: true });
    const staging = mkdtempSync(join(output, ".download-"));
    try {
      gh(["run", "download", runId, "--name", "graphify", "--dir", staging]);
      const graph: unknown = JSON.parse(readFileSync(join(staging, "graph.json"), "utf8"));
      const metadata: unknown = JSON.parse(readFileSync(join(staging, "metadata.json"), "utf8"));
      if (
        typeof graph !== "object" ||
        graph === null ||
        !("nodes" in graph) ||
        !Array.isArray(graph.nodes) ||
        graph.nodes.length === 0 ||
        typeof metadata !== "object" ||
        metadata === null ||
        !("source_attributes" in metadata)
      ) {
        throw new Error("Graphify の共有成果物が不正です");
      }

      let target = output;
      if (seed) {
        renameSync(join(staging, "metadata.json"), join(target, "seed-metadata.json"));
        renameSync(join(staging, "graph.json"), join(target, "graph.json"));
      } else {
        const shared = join(output, "shared");
        mkdirSync(shared, { recursive: true });
        target = join(shared, artifactId);
        try {
          renameSync(staging, target);
        } catch (error) {
          if (
            !existsSync(join(target, "graph.json")) ||
            !existsSync(join(target, "metadata.json"))
          ) {
            throw error;
          }
        }
      }
      console.log(
        `Graphify の共有グラフを取得しました (${branch}, run ${runId}, ${target}/graph.json)`,
      );
    } finally {
      rmSync(staging, { recursive: true, force: true });
    }
  }
} catch (error) {
  console.error(`Graphify: ${errorMessage(error)}`);
  process.exitCode = 1;
}
