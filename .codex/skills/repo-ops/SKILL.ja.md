> **このファイルは [`SKILL.md`](SKILL.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `SKILL.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> スキルとして読み込まれるのは `SKILL.md` だけです。このファイルは人間が読むための翻訳です。

# Repo Ops

1. 失敗したコマンド・終了コード・worktree・診断を特定する。
2. 版のずれなら実行ファイルと mise.toml、インストールなら importer・ロック・pnpm のピン、フックなら .lefthook.yaml とゲートログ全文を照合する。
3. ポート衝突では所有 worktree を確認し空きポートを明示する。
4. .makefiles/README.md の担当ターゲットを読み、原因に絞って復旧して元の操作を再実行する。
5. 導入と例外的なフック回避は個別に確認する。
6. worktree の削除が承認済みの場合は、削除する前に対象の worktree 内で `make ai-dev-tools-network-clean` を実行する。このコマンドが削除するのは、対象の worktree が所有する未使用の Compose ネットワークだけ。`make review-clean` は、選択した各 worktree を削除する前に同じ片付けを試みる。
