export type ParityKind = "skill" | "agent";
export type ParitySide = "claude" | "codex";

export type ParityException = {
  kind: ParityKind;
  name: string;
  side: ParitySide;
  reason: string;
  removeWhen: string;
};

export type ParityFinding = {
  kind: ParityKind;
  name: string;
  side: ParitySide;
  message: string;
};

export const PARITY_EXCEPTIONS: readonly ParityException[] = [
  {
    kind: "skill",
    name: "sync-ai",
    side: "claude",
    reason: "Claude から Codex を起動する片方向の移植手順を持つ",
    removeWhen: "Codex から Claude を起動する移植手順を実装したとき",
  },
  {
    kind: "skill",
    name: "images-pin",
    side: "codex",
    reason: "Codex には管理イメージ更新用の独立スキルがあり、Claude は make 手順を使う",
    removeWhen: "Claude に同名の独立スキルを設けたとき、または Codex 側を廃止したとき",
  },
  {
    kind: "skill",
    name: "cluster-bootstrap",
    side: "claude",
    reason:
      "Claude Code の窓を立ち上げて片付ける手順を持ち、Codex 側は start-agent-cluster が受け持つ",
    removeWhen: "Codex 側に同名のスキルを設けたとき、または Claude 側を廃止したとき",
  },
  {
    kind: "skill",
    name: "cluster-lead",
    side: "claude",
    reason: "Claude Code の窓を統括する手順を持ち、Codex 側は start-agent-cluster が統括まで含む",
    removeWhen: "Codex 側に同名のスキルを設けたとき、または Claude 側を廃止したとき",
  },
  {
    kind: "skill",
    name: "cluster-worker",
    side: "claude",
    reason: "Claude Code の worker の窓が読む手順を持ち、Codex 側は worker への指示文に含める",
    removeWhen: "Codex 側に同名のスキルを設けたとき、または Claude 側を廃止したとき",
  },
  {
    kind: "skill",
    name: "start-agent-cluster",
    side: "codex",
    reason: "Codex のクラスタの手順を 1 つで持ち、Claude 側は cluster- で始まる 3 つに分けている",
    removeWhen: "Codex 側を Claude 側と同じ 3 つに分けたとき、または廃止したとき",
  },
];

/**
 * Claude と Codex の定義名を照合し、片側だけの定義と陳腐化した例外を返す。
 *
 * @param kind - 照合する定義の種類。
 * @param claudeNames - Claude 側の定義名。
 * @param codexNames - Codex 側の定義名。
 * @param exceptions - 片側だけに置く定義の宣言。
 * @returns 対応関係と例外宣言の違反。
 */
export function checkParity(
  kind: ParityKind,
  claudeNames: readonly string[],
  codexNames: readonly string[],
  exceptions: readonly ParityException[],
): ParityFinding[] {
  const claude = new Set(claudeNames);
  const codex = new Set(codexNames);
  const findings: ParityFinding[] = [];
  const declared = new Set<string>();

  for (const exception of exceptions.filter((entry) => entry.kind === kind)) {
    const key = `${exception.side}:${exception.name}`;
    if (declared.has(key)) {
      findings.push({
        kind,
        name: exception.name,
        side: exception.side,
        message: "例外が重複しています",
      });
    }
    declared.add(key);
    if (!exception.reason.trim() || !exception.removeWhen.trim()) {
      findings.push({
        kind,
        name: exception.name,
        side: exception.side,
        message: "例外の理由と解除条件が必要です",
      });
    }
    const [owned, opposite]: [Set<string>, Set<string>] =
      exception.side === "claude" ? [claude, codex] : [codex, claude];
    if (!owned.has(exception.name) || opposite.has(exception.name)) {
      findings.push({
        kind,
        name: exception.name,
        side: exception.side,
        message: "例外の対象が消えたか、対応側が追加されました",
      });
    }
  }

  for (const name of new Set([...claude, ...codex])) {
    const side = claude.has(name) ? "claude" : "codex";
    if (claude.has(name) === codex.has(name) || declared.has(`${side}:${name}`)) continue;
    findings.push({ kind, name, side, message: "対応する定義がありません" });
  }

  return findings;
}

/**
 * スキルディレクトリごとの入口ファイルの欠落を返す。
 *
 * @param side - 検査するエージェント側。
 * @param names - スキルディレクトリ名。
 * @param exists - 入口ファイルの存在判定。
 * @returns 入口ファイルがないスキル。
 */
export function checkSkillEntryPoints(
  side: ParitySide,
  names: readonly string[],
  exists: (name: string) => boolean,
): ParityFinding[] {
  return names
    .filter((name) => !exists(name))
    .map((name) => ({ kind: "skill", name, side, message: "`SKILL.md` がありません" }));
}
