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
    name: "start-agent-cluster",
    side: "codex",
    reason: "Codex のタスク制御を使う worker 構築手順を持つ",
    removeWhen: "Claude に同名の worker 構築スキルを設けたとき、または Codex 側を廃止したとき",
  },
];

/**
 * Claude と Codex の定義名を照合し、片側だけの定義と陳腐化した例外を返す。
 *
 * @param kind 照合する定義の種類。
 * @param claudeNames Claude 側の定義名。
 * @param codexNames Codex 側の定義名。
 * @param exceptions 片側だけに置く定義の宣言。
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
    const present =
      exception.side === "claude" ? claude.has(exception.name) : codex.has(exception.name);
    const opposite =
      exception.side === "claude" ? codex.has(exception.name) : claude.has(exception.name);
    if (!present || opposite) {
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
 * @param side 検査するエージェント側。
 * @param names スキルディレクトリ名。
 * @param exists 入口ファイルの存在判定。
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
