> **このファイルは [`SKILL.md`](SKILL.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `SKILL.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> スキルとして読み込まれるのは `SKILL.md` だけです。このファイルは人間が読むための翻訳です。

# Impl Review

実装者から独立したレビュー担当を選び、観点ごとに調査して残った所見を検証する。実行時確認と外部投稿の承認は統括が担う。

入力、判断、使用する資料、検証は[リポジトリ手順](../../../.claude/skills/impl-review/SKILL.md)に従う。相対リンクはそのファイルから解決し、確認は現在の会話で行う。連鎖するスキルは利用可能な Codex 版を使い、必須の機能が使えない場合は依存する作業に進む前に該当箇所を伝える。

この手順で使う Codex ロールは [adversarial-reviewer](../../../.codex/agents/adversarial-reviewer.toml), [review-verifier](../../../.codex/agents/review-verifier.toml), [type-design-reviewer](../../../.codex/agents/type-design-reviewer.toml)。該当する担当に範囲・入力・根拠を渡す。承認と書き込みは統括が担い、独立レビューとして報告する前に担当者の独立性を確認する。
