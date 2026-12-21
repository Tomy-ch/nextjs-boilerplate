> **このファイルは [`CODEX.md`](CODEX.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `CODEX.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `CODEX.md` だけです。このファイルは人間が読むための翻訳です。

# Codex CLI

エージェントに共通するリポジトリルールは [`AGENTS.md`](AGENTS.md) を読み、それに従う。このファイルは Codex の入口であり、共通ルールの写しではない。

フィードバックや進捗報告の後も作業を続ける条件は、[`AGENTS.md` の Task Execution Protocol](AGENTS.md#task-execution-protocol) と [Where You May Stop](AGENTS.md#where-you-may-stop) が定める。

## リポジトリのスキル

リポジトリの Codex スキルは、Codex のプロジェクト設定とともに `.codex/skills/<name>/` に置く。`.agents/` にはスキルファイルもスキルディレクトリへのリンクも置かない。そのディレクトリは共有の機械可読な作業記録を持つ。

Codex CLI は `.codex/skills/` のスキルを自動検出しない。タスクでスキルが必要になったら、このセッションでその `SKILL.md` をパスから読み、手順に従う。ローカル手順の `$name` は `.codex/skills/name/SKILL.md` を読んで適用する意味であり、Codex のスキル選択画面に登録済みであることを示さない。使用前に参照先のリソースを確認する。手動で読み込んだことを自動検出として報告しない。

プロジェクトのフックが有効で信頼されていれば、`SessionStart` フックがこの入口を知らせる。このフックは助言であり、コマンドをブロックしない。信頼済みのチェックアウトでは、`.codex/rules/` のプロジェクトコマンドルールが sandbox 外の実行に適用される。新しい Codex CLI セッションで `/debug-config` と `/status` を使い、実際に有効な設定を確認する。

信頼済みプロジェクトのデフォルトは、ネットワークアクセスを伴う `workspace-write` と `on-request` 承認である。リポジトリのツールが使う一時 socket のため、`TMPDIR` は書き込み可能なままにする。優先順位の高い管理設定やコマンドラインからの上書きによって、実際のポリシーは変わりうる。sandbox はファイルシステムを制限し、コマンドルールは sandbox 外での実行を分類する。どちらも `AGENTS.md` の承認条件や停止条件を置き換えない。

## worktree と Git 操作

実装を始める前に `origin` を取得し、現在の release ブランチを解決する。Codex の worktree ディレクトリの下で、分離した worktree の feature ブランチを使う。他の worktree やブランチは保持する。

コミットとプルリクエストには、リポジトリの `commit` と `submit-pr` スキルを使う。タスクの feature ブランチへの通常の push は、その手順に従う。既存 PR ブランチで amend した後の確認、履歴書き換えの禁止、保護ブランチのルールは `AGENTS.md` が定める。既存 PR のベースが必要なら `baseRefName` を使い、別の release ブランチを推測しない。

現在の worktree で新しいブランチが必要なら、`sh .codex/scripts/git-switch-new.sh BRANCH [START_POINT]` を使う。オプションや余分な引数は拒否する。別の worktree を作る場合は、`git worktree add -b BRANCH PATH START_POINT` で新しいブランチを作る。この形式はコマンドルールで許可され、ほかの worktree 作成形式はこのルールでは自動許可されない。

通常の Git 操作では、`git add -- PATH`、`git diff -- PATH`、`git diff --cached -- PATH`、`git log -- PATH`、`git show -- PATH` により、パス引数の前にオプションの解釈を終える。ルールはこれらの形式と列挙した Git の参照を許可する。コミットと push にはリポジトリの commit と PR の手順を使う。

## make の実行

`.codex/scripts/make-ai.sh` に列挙したチェックは、`sh .codex/scripts/make-ai.sh ai-<target>` を使い、一つのターゲットだけを余分な引数なしで実行する。このスクリプトは読み取り専用の `help`、`load-status`、`base-branch` も受け付ける。ツールから承認を求められたら、スクリプトの場所と workdir を確認する。その他のタスクでは、`AGENTS.md` の承認ルールに従って直接 `make` を使える。`ai-` ターゲットを含め、ツール呼び出し一回につきターゲットは一つだけにする。最初のターゲットへの承認を使って別の操作を実行しないよう、追加ターゲットや Make 変数・オプションを付けない。

## コマンド引数と承認

オプションと環境変数は、それを使うコマンドに付ける。たとえば必要なときは、Vitest の worker 数制限をテストコマンドに付ける。通常の push はフックを有効にした `git push origin <branch>` を使い、ツールの出力を直接読む。

一度だけの呼び出しに固有の環境変数上書きやログのリダイレクトが必要なときは、その呼び出しへの承認を求める。ブランチ名や一時ログのパスに依存する恒久的なルールは提案しない。

実行ツールの `workdir` に対象ディレクトリを渡し、承認ルールに一致する引数順でコマンドを直接呼ぶ。先頭に `env`、シェルラッパー、代入を付けて一致する prefix を変えない。sandbox が許可されるはずのコマンドを拒否した場合は、再試行前に実際の呼び出しと読み込まれたルールを調べる。拒否を避けるだけのために権限を広げたり、worktree を移したりしない。

ルールは、PR、Issue、run、workflow、release、リポジトリ情報、検索に関する通常の `gh` 読み取りコマンドを許可する。GitHub の REST GET には `sh .codex/scripts/gh-read.sh api-get <path>` を使い、名前付きの読み取り専用 query には `graphql-query <query>` を使う。スクリプトは機密情報に関わるパスと mutation の語を拒否する。Issue や PR の本文にはユーザーが書いた機密情報が含まれうるため、応答は確認して扱う。直接 `gh api` を実行する場合は、REST メソッドまたは GraphQL の操作、対象、リクエストの影響を示し、その実行について承認を得る。GitHub 上の削除、リポジトリのアーカイブ、ワークフローの無効化も、対象と影響を示し、その実行について承認を得る。削除する場合は復元の可否も説明する。

実装の承認がある場合、タスクが所有するサービスの起動、`.codex/http-probe.sh` による loopback endpoint の確認、停止は一連の動作確認として扱う。sandbox が必要な socket や loopback リクエストをブロックした場合は、その確認を行える最小限のツール権限昇格を求める。昇格が却下されたら、別のツールに切り替えて回避しない。
