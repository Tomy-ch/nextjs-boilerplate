import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";

import {
  devToolsProjectName,
  readComposeNetwork,
  removableNetworkId,
  WORKTREE_LABEL,
} from "./network.js";

/**
 * 作業ツリーの Compose 識別子を付けて、待ち時間を制限した Docker 操作を行う。
 * @param worktree - 作業ツリーの絶対パス
 * @param worktreeId - 作業ツリーの Compose 識別子
 * @param args - Docker CLI に渡す引数
 * @returns 前後の空白を除いた標準出力
 * @throws Docker が利用できないか、操作を完了できなかった場合
 */
function docker(worktree: string, worktreeId: string, args: readonly string[]): string {
  const result = spawnSync("docker", args, {
    cwd: worktree,
    env: { ...process.env, DEV_TOOLS_WORKTREE_ID: worktreeId },
    encoding: "utf8",
    timeout: 5_000,
    stdio: ["ignore", "pipe", "ignore"],
  });
  if (result.status !== 0) throw new Error(args.slice(0, 2).join(" "));

  return result.stdout.trim();
}

/** 現在の作業ツリーの未使用な開発用 Compose ネットワークを片付ける。 */
function main(): void {
  const worktree = realpathSync(process.env["DEV_TOOLS_CLEAN_WORKTREE"] ?? process.cwd());
  const worktreeId = devToolsProjectName(worktree);
  const config: unknown = JSON.parse(
    docker(worktree, worktreeId, [
      "compose",
      "--project-name",
      worktreeId,
      "-f",
      "docker-compose.dev-tools.yml",
      "config",
      "--format",
      "json",
    ]),
  );
  const expected = readComposeNetwork(config);
  if (expected?.project !== worktreeId) {
    console.log("開発用 Compose ネットワークの設定を確認できないため、片付けを省略しました。");
    return;
  }

  const listed = docker(worktree, worktreeId, [
    "network",
    "ls",
    "--no-trunc",
    "--quiet",
    "--filter",
    `label=${WORKTREE_LABEL}=${worktreeId}`,
    "--filter",
    `label=com.docker.compose.project=${expected.project}`,
  ]);
  if (listed === "") return;

  for (const candidate of listed.split("\n")) {
    if (!/^[0-9a-f]{64}$/.test(candidate)) continue;

    try {
      const inspected: unknown = JSON.parse(
        docker(worktree, worktreeId, ["network", "inspect", candidate]),
      );
      const network = removableNetworkId(inspected, candidate, worktreeId, expected);
      if (
        network === undefined ||
        docker(worktree, worktreeId, [
          "ps",
          "--all",
          "--quiet",
          "--filter",
          `network=${network}`,
        ]) !== ""
      ) {
        console.log(
          "所有または未使用を確認できないため、開発用 Compose ネットワークを残しました。",
        );
        continue;
      }

      docker(worktree, worktreeId, ["network", "rm", network]);
      console.log("開発用 Compose ネットワークを片付けました。");
    } catch {
      try {
        const remaining = docker(worktree, worktreeId, [
          "network",
          "ls",
          "--no-trunc",
          "--quiet",
          "--filter",
          `id=${candidate}`,
        ]);
        if (remaining === "") continue;

        const containers = docker(worktree, worktreeId, [
          "ps",
          "--all",
          "--quiet",
          "--filter",
          `network=${candidate}`,
        ]);
        if (containers !== "") {
          console.log("使用中の開発用 Compose ネットワークを残しました。");
          continue;
        }
      } catch {
        console.error("Docker で開発用 Compose ネットワークの状態を再確認できませんでした。");
        process.exitCode = 1;
        continue;
      }
      console.error("Docker で開発用 Compose ネットワークの片付けを完了できませんでした。");
      process.exitCode = 1;
    }
  }
}

if (process.argv[2] === "--project-name") {
  console.log(devToolsProjectName(realpathSync(process.cwd())));
} else {
  try {
    main();
  } catch {
    console.error(
      "Docker または作業ツリーを確認できないため、ネットワークの片付けを省略しました。",
    );
    process.exitCode = 1;
  }
}
