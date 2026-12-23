> このファイルは `SKILL.md`（canonical / 英語）の日本語参考訳です。スキルとしては読み込まれません。

# Graphify Code

`mise.toml` の固定版 Graphify で、現在の worktree のコードグラフを生成する。

## 使うとき

ローカルなコードグラフの生成・更新、分割 JSON の作成、共有グラフの取得を依頼されたときに使う。
共有版は `make ai-graphify-fetch` で取得し、`tmp/ai-logs/graphify-fetch.txt` に出るパスをクエリの `--graph` に渡す。
共有メタデータで生成元コミットを確認する。

## 使わないとき

セマンティック抽出、モデルによるコミュニティの命名、インストールは別の作業として扱う。

## 手順 1. グラフを生成する

対象の worktree、HEAD、ローカル変更を確認する。その worktree で `make ai-graphify-update` を実行する。

## 手順 2. グラフをエクスポートする

`make ai-graphify-export` を実行する。出力ファイルは [Make コマンド一覧](../../../.makefiles/README.ja.md#graphify) にある。

## 確認

`make ai-graphify-check` を実行する。ノードとエッジの件数、抽出時の警告、記録されたコミットと HEAD の
比較結果を報告する。抽出対象にローカル変更があればその旨を伝え、生成物は worktree に置く。
