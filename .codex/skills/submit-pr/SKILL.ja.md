> **このファイルは [`SKILL.md`](SKILL.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `SKILL.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> スキルとして読み込まれるのは `SKILL.md` だけです。このファイルは人間が読むための翻訳です。

# Submit Pr

1. 認証、現在ブランチ、作業ツリー、既存 PR を確認する。
2. 既存なら PR のベース、新規ならリリース解決結果を使い、履歴を書き換えず同期する。
3. 実装とテストのレビューを理由付きで個別提示する。
4. 差分全体と .github/pull_request_template.md から日本語の件名・本文を作る。
5. PR が起点 Issue の完了条件を満たす場合は、対象の Issue URL と Development への紐付けを PR の承認に含める。デフォルトブランチへのマージで Issue が自動で閉じる場合は、その結果も示す。完了判定は Issue の条件と確認結果に基づける。ブランチ名や本文の参照は完了の根拠にしない。ベース、head、件名、本文、draft か通常かを示して承認を受ける。
6. 既存 PR は AGENTS.md の確認条件を守る。
7. pre-push フックと secret scan を有効にし、機能ブランチを明示して push する。検査が失敗したら結果を伝え、原因を解決して同じフックを通す。
8. 新規作成または既存 PR を確認し、本文変更は許可範囲で行う。
9. 実 URL とベースを確認し、新規作成後に `CLOSED_LOOP_CODEX=1 .agents/closed-loop/marks.sh prOpenedAt` を実行する。
10. 承認済みで起点 Issue の完了条件を満たした PR は、GitHub の PR の **Development** 欄で対象 Issue に紐付ける。既に紐付いている場合はそのまま確認する。本文での参照は別扱いとする。`gh pr view <pr> --json closingIssuesReferences --jq '.closingIssuesReferences[].url'` に対象 Issue の URL があることを確認する。完了条件の確認前に PR を開いた場合は、条件を満たした時点でマージ前にこの手順へ戻る。リンクを作成または確認できない場合は、PR と Issue の URL を示して作業が残っていることを報告する。
11. 承認済みの PR の作成または更新に成功したら、必要な Issue の紐付け手順と PR の結果報告を済ませ、その PR の現在の worktree で最後のローカル操作として `make ai-dev-tools-network-clean` を実行する。Issue の紐付けだけを行った場合や PR の作成・更新に失敗した場合は、クリーンアップを省く。クリーンアップが失敗したら、公開済みの PR URL と一緒に失敗を報告する。CI の修正で再作業する場合も、次回の Compose 実行でネットワークが再作成される。
