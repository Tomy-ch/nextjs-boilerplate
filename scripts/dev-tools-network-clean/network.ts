import { createHash } from "node:crypto";

import { z } from "zod";

export const WORKTREE_LABEL = "io.github.tomy-ch.dev-tools.worktree";

const composeSchema = z.object({
  name: z.string().min(1),
  networks: z.object({
    default: z.object({ name: z.string().min(1), external: z.literal(false).optional() }),
  }),
});

const networkSchema = z.tuple([
  z.object({
    Id: z.string().regex(/^[0-9a-f]{64}$/),
    Name: z.string(),
    Labels: z.record(z.string(), z.string()),
    Containers: z.record(z.string(), z.unknown()),
  }),
]);

export type ComposeNetwork = {
  readonly project: string;
  readonly name: string;
};

/**
 * 同名の worktree 同士で開発用 Compose プロジェクトを分ける。
 * @param worktree - シンボリックリンク解決後の作業ツリーの絶対パス
 * @returns Compose プロジェクト名
 */
export function devToolsProjectName(worktree: string): string {
  const id = createHash("sha256").update(worktree).digest("hex").slice(0, 24);
  return `dev-tools-${id}`;
}

/**
 * Compose の設定結果から片付けの対象を取得する。
 * @param value - Compose が解決した設定
 * @returns プロジェクトと既定ネットワークの名前。外部ネットワークや不正な設定なら undefined
 */
export function readComposeNetwork(value: unknown): ComposeNetwork | undefined {
  const result = composeSchema.safeParse(value);
  if (!result.success) return undefined;

  return { project: result.data.name, name: result.data.networks.default.name };
}

/**
 * 完全な ID と所有者が一致し、接続中のコンテナがないネットワークを特定する。
 * @param value - Docker のネットワーク検査結果
 * @param candidate - 一覧で取得した完全なネットワーク ID
 * @param worktreeId - 現在の作業ツリーの識別子
 * @param expected - Compose が解決したプロジェクトとネットワーク
 * @returns 削除候補の完全な ID。一致や未使用を確認できなければ undefined
 */
export function removableNetworkId(
  value: unknown,
  candidate: string,
  worktreeId: string,
  expected: ComposeNetwork,
): string | undefined {
  const result = networkSchema.safeParse(value);
  if (!result.success) return undefined;

  const [network] = result.data;
  if (
    network.Id !== candidate ||
    network.Name !== expected.name ||
    network.Labels[WORKTREE_LABEL] !== worktreeId ||
    network.Labels["com.docker.compose.project"] !== expected.project ||
    network.Labels["com.docker.compose.network"] !== "default" ||
    Object.keys(network.Containers).length !== 0
  ) {
    return undefined;
  }

  return network.Id;
}
