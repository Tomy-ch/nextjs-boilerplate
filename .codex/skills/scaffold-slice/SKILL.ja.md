> **このファイルは [`SKILL.md`](SKILL.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `SKILL.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> スキルとして読み込まれるのは `SKILL.md` だけです。このファイルは人間が読むための翻訳です。

# Scaffold Slice

このスキルは順序と引き継ぎを管理する。source は子スキルと generator が書き、このスキル自身は直接書かない。

1. `docs/playbook.md`、`openapi/README.md`、`architecture.ts`、子スキルを読む。feature と screen の名前、operation ID、共有表示型、必要な entry point を特定して確認する。既存 path を検出して該当 step を確認済み chain から除く。
2. 全 operation を取得済み契約で確認し、`make ai-api-gen-check` を実行する。公開済み operation が欠ける場合は `openapi/sources.yaml` の厳密な ref 変更を提案し、確認後に `make ai-api-fetch` と `make ai-api-gen` を実行する。backend が未公開なら止める。生成物を手で編集しない。共有 schema の変更に影響される利用者を列挙する。
3. 共有型に `$scaffold-model`、次に接続に `$scaffold-adapter` を使う。名前、形、operation ID、既に決めた事項を渡す。子の導出が未解決または失敗なら止める。
4. screen directory がなければ `pnpm gen feature <name> --screen=<screen>` を実行する。view、story、仕様、screen test は見た目の決定後に `$new-feature` に任せる。
5. 必要な entry point ごとに `$scaffold-route` を使う。別の場所に属するという根拠ある判断は記録し、失敗でなければ続ける。
6. 新しい model、adapter unit、app action に `$scaffold-test` を一度使う。screen unit は `$new-feature` に任せ、request 境界の test は adapter と route のスキルが作る。全変更宣言に `$settle-comments` を一度実行する。
7. untracked file を含む変更ファイル mode で、対象 kernel に `$arch-check` を実行する。完全な報告を修正済みと扱わずに伝える。各 step の実施・省略・停止、ファイル、schema 利用者、model reviewer の状態、screen の引き継ぎを報告する。`AGENTS.md` に従い `$impl-review` と `$test-review` を別々に見積って尋ね、このスキルでは実行しない。commit と push をしない。
