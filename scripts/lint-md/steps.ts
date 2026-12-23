// Markdown の検査を通す順の宣言。実行そのものは入口([index.ts](index.ts))が持つ。

/** 検査 1 段。 */
export type LintStep = {
  /** 失敗時に名指しする名前。 */
  name: string;
  /** 実行するコマンドと引数。 */
  command: readonly string[];
};

/**
 * 通す順の段。
 *
 * @remarks
 * 前の段が落ちたら後ろは走らせません。体裁が崩れたままの本文へ意味の検査を当てても、読む価値の
 * ある指摘になりません。
 */
export const LINT_STEPS: readonly LintStep[] = [
  { name: "markdownlint", command: ["markdownlint-cli2"] },
  { name: "mermaid-lint", command: ["tsx", "scripts/mermaid-lint"] },
  { name: "skill-lint", command: ["tsx", "scripts/skill-lint"] },
  // boilerplate-only:begin
  { name: "premise-lint", command: ["tsx", "scripts/premise-lint"] },
  // boilerplate-only:end
];
