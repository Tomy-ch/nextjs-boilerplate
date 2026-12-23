> **このファイルは [`SKILL.md`](SKILL.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `SKILL.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> スキルとして読み込まれるのは `SKILL.md` だけです。このファイルは人間が読むための翻訳です。

# Commit

1. pnpm fix の後、ブランチ、HEAD、インデックス、未ステージ・未追跡ファイル、進行中の Git 操作、PR の状態を確認する。
2. 保護ブランチと未完了の Git 操作では停止する。
3. ステージ済み限定と dry-run を尊重する。
4. 意図別に分割案と .lefthook.yaml のフックを示し、承認後に明示パスだけをステージする。
5. commitlint の接頭辞と日本語の件名を使い、分割手順に従い `CLOSED_LOOP_CODEX=1 git commit --no-verify` で記録する。`commitAt` は post-commit だけが打刻する。
6. 各コミットと残差を確認し、push は $submit-pr に渡す。
