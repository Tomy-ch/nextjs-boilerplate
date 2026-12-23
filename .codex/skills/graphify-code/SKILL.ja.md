> **このファイルは [`SKILL.md`](SKILL.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `SKILL.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> スキルとして読み込まれるのは `SKILL.md` だけです。このファイルは人間が読むための翻訳です。

# Graphify Code

## 構造を調べる

共有版を使うときは `make ai-graphify-fetch` を実行し、`tmp/ai-logs/graphify-fetch.txt` に出るパスをクエリの `--graph` に渡す。同じディレクトリのメタデータで生成元コミットを確認する。

グラフは呼び出し元、参照先、推移的な影響範囲の調査に使う。影響範囲は
`graphify affected "<symbol>"`、要素間の関係は `graphify query "<question>"` で調べ、
`--graph` に対象グラフのパスを渡す。見つけた箇所は `rg` とその領域の正本で確かめる。

- 文字列の厳密な検索や「存在しない」の確認は `rg` を使う。「存在しない」と述べるときは検索範囲も示す。
  グラフの問い合わせ結果は途中で打ち切られる場合がある。
- 文書の文言を確認するときは正本を開く。AST のみのグラフには Markdown が入らない場合がある。
  抽出モードと文書レイヤーの生成元コミットはメタデータで確認する。
- 未コミットの変更は `git diff` を読み、現在の worktree のファイルを `rg` で調べる。共有グラフは公開時点のコミットを表し、
  ローカルのグラフがその変更を含むのは抽出時に変更があった場合に限る。

## ローカルグラフを生成して検証する

- 指定された NJBP の worktree を使う。抽出前に HEAD と作業ツリーを確認する。
- `make ai-graphify-update` で、`mise.toml` の固定版 Graphify を使って AST をローカルで抽出する。
- `make ai-graphify-export` と `make ai-graphify-check` で、`graphify-out/` の分割 JSON を生成し、照合する。
- 抽出時の警告と `graphify-out/metadata.json` の件数を報告し、記録されたコミットを HEAD と比較する。作業ツリーに変更がある場合は、その内容も取り込んだことを明記する。
- セマンティック抽出、コミュニティの命名、外部サービス、インストーラーの操作は別の依頼で扱う。生成物はローカルに置く。

出力ファイルは [Make コマンド一覧](../../../.makefiles/README.ja.md#graphify) を参照。
