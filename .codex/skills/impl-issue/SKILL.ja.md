> **このファイルは [`SKILL.md`](SKILL.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `SKILL.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> スキルとして読み込まれるのは `SKILL.md` だけです。このファイルは人間が読むための翻訳です。

# Impl Issue

1. Issue を読み、到達点（commit・PR・merge）、所見の扱い、範囲外 Issue、停止条件への対応、未決事項の導出、計画の深さを利用者と確定する。
2. 最新ベースと専用 worktree を確認し、受け入れ条件・対象パス・資料・検査・対象外を記録する。
3. 選んだ方式に応じて独立した Codex の計画確認と利用者承認を得る。
4. モデルの独立性が確保できなければ明示する。
5. 各段の境界で `CLOSED_LOOP_CODEX=1 .agents/closed-loop/marks.sh <name>` を実行する。承認時は `planApprovedAt`、実装開始時は `implStartedAt` を指定する。
6. 画面は $new-feature、スキルは $manage-skill に渡す。
7. AGENTS.md の停止条件と計画外パスで停止する。
8. 計画と結果を照合し、$settle-comments の後で $impl-review と $test-review を個別に提示する。
9. 到達点に応じて $commit と $submit-pr を使う。$submit-pr に起点 Issue の URL、完了条件、どの条件を満たしたかを示す根拠を渡す。Issue コメントの投稿やベースライン公開は、宛先と内容を示して当該の外部操作を承認された後に行う。
10. マージ直前にベース・必須検査・権限を確認する。PR が Issue の完了条件を満たす場合は、マージ前に $submit-pr の手順で Development の紐付けを確認する。マージ後に `CLOSED_LOOP_CODEX=1 .agents/closed-loop/marks.sh mergedAt` を実行する。
11. 終了手順で worktree の削除が承認済みの場合は、その worktree 内で `make ai-dev-tools-network-clean` を実行してから削除する。ローカルブランチは残す。
