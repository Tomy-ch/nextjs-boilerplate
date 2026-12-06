> **このファイルは [`SKILL.md`](SKILL.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `SKILL.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> スキルとして読み込まれるのは `SKILL.md` だけです。このファイルは人間が読むための翻訳です。

# Scaffold Model

1. 名前、画面上の意味、参照元、状態、field、backend 由来の識別子を決める。製品上の意味が欠ける場合は推測せず確認する。`src/model/README.md`、ADR 0027・0028・0029、adapter が返す場合は `src/adapters/README.md`、類似 module を読む。feature 内に置くべき型、業務判断、契約型の複製なら止める。
2. 全 `## Audit Criteria` 行と `forbidden` tag に答える計画を作る。ファイル、export、brand、test 対象を示して、書き込み前に確認する。依存、公開 `unknown`、cast、comment を増やさない。
3. 計画した module だけを `src/model/` に書く。README が module table を管理する場合、英語行を更新し、`$canonicalize-doc` で日本語訳を同期する。
4. 著者とは別の Codex worker に [type-design-reviewer](../../../.codex/agents/type-design-reviewer.toml) を適用させ、厳密なファイルと static verdict を渡す。reviewer は読取専用で、用意できなければ未検証と報告する。所見を示し、各修正の適用前にユーザーの判断を得る。後の `$impl-review` の見積りに使えるよう対象を記録する。
5. 単独では `$scaffold-test` と `$settle-comments` を実行し、`$scaffold-slice` からは共通 pass に任せる。監査行への計画、reviewer の所見、test、README の不足を報告する。commit しない。
