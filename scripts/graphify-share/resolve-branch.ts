/**
 * 共有グラフを公開するブランチか判定します。
 *
 * @param branch - 短いブランチ名。追跡先がなければ空文字列
 * @returns Graphify ワークフローの公開対象なら true
 */
function publishesGraph(branch: string): boolean {
  return branch === "production" || branch.startsWith("release/") || branch.startsWith("hotfix/");
}

/**
 * worktree の作業ベースに対応する共有グラフの公開元を特定します。
 *
 * @param currentBranch - worktree のブランチ名。detached HEAD なら空文字列
 * @param pullRequestBases - 対象ブランチを head とする同一リポジトリのオープンな PR のベース
 * @param upstreamBranch - origin の追跡先。対象のローカルブランチや追跡先がなければ空文字列
 * @returns 公開元の短いブランチ名
 * @throws 公開元を一意に特定できない場合や、照会に失敗した場合
 */
export function resolveGraphifyBranch(
  currentBranch: string,
  pullRequestBases: (branch: string) => readonly string[],
  upstreamBranch: (branch: string) => string,
): string {
  const visited = new Set<string>();
  let branch = currentBranch;

  while (branch !== "" && !visited.has(branch)) {
    if (publishesGraph(branch)) return branch;
    visited.add(branch);

    const [base, anotherBase] = pullRequestBases(branch);
    if (anotherBase !== undefined) {
      throw new Error(
        "公開先が異なる可能性のある PR が複数あります。GRAPHIFY_BRANCH を指定してください。",
      );
    }
    if (base === undefined) {
      const upstream = upstreamBranch(branch);
      if (publishesGraph(upstream)) return upstream;
      break;
    }
    branch = base;
  }

  throw new Error(
    "作業のベースになる公開ブランチを特定できません。GRAPHIFY_BRANCH を指定してください。",
  );
}
