> **このファイルは [`CODEX.md`](CODEX.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `CODEX.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `CODEX.md` だけです。このファイルは人間が読むための翻訳です。

# Codex CLI

共有のリポジトリルールについては、[`AGENTS.md`](AGENTS.md) を読み、従ってください。このファイルは Codex のエントリポイントであり、ルールのコピーではありません。

フィードバックや進捗報告の後にタスクをどう続けるかは、[`AGENTS.md` の Task Execution Protocol](AGENTS.md#task-execution-protocol) と [Where You May Stop](AGENTS.md#where-you-may-stop) が定めています。

プロジェクトのフックが有効で信頼されている場合、`SessionStart` フックがこの参照を渡します。フックは補助的なもので、コマンドをブロックしません。`.codex/rules/` にあるプロジェクトのコマンドルールは、信頼されたチェックアウトでサンドボックス外の実行に適用されます。新しい Codex CLI セッションで `/debug-config` と `/status` を使い、有効な設定を確認してください。

## make の実行

`ai-` 付きのターゲットも含め、`make` はツール呼び出し1回につき1ターゲットだけ実行してください。たとえば `make ai-actionlint` と `make ai-shellcheck` は別々に呼び出します。承認が必要な場合は、ターゲットと引数ごとに承認を得てください。別のターゲットを末尾に追加したり、Make 変数やオプションを使って、最初のターゲットへの承認で別の操作を実行したりしないでください。
