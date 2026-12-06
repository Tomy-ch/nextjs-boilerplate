> **このファイルは [`SKILL.md`](SKILL.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `SKILL.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> スキルとして読み込まれるのは `SKILL.md` だけです。このファイルは人間が読むための翻訳です。

# Scaffold Adapter

1. 名前と `operationId` を特定する。`src/adapters/README.md`、`src/adapters/server/http/README.md`、取得済み契約、生成 schema、generator、類似 module を読む。全 operation の存在、`make ai-api-gen-check` の成功、配置先の未使用、表示型の有無を確認する。backend 契約がなければ引き継いで止める。drift は文書化された generator で直し、生成物を手で編集しない。
2. README と operation の `security`・response から、分類、接続 port、`allowAnonymous`、lifetime、taint、表示型への変換、URL budget を導き、根拠を示す。根拠のない必要事項があれば、解決に必要な情報を示して止める。
3. adapter README の該当する全 `## Audit Criteria` 行と `forbidden` tag に対する計画を作る。生成ファイル、export、test を列挙し、書き込み前に計画を確認する。
4. `pnpm gen adapter <name>` を実行し、配置拒否なら止める。配置されたファイルだけに計画した接続を書き込む。生成 schema は内部で使い、公開 signature に生成型を出さない。捨てた stub を固定する generator の test は削除し、実際の test は Step 5 の担当スキルに作らせる。comment と依存は増やさない。
5. 結果を計画と照合する。request 境界に `$scaffold-integration-test` を実行し、単独実行では変換・unit に `$scaffold-test` も使う。`$scaffold-slice` からの実行では unit pass を共通の test step に任せる。単独実行では `$settle-comments` を最後に使い、slice 実行では統括に任せる。導出、ファイル、test、引き継ぎを報告する。commit しない。

書き込みは generator とその出力の編集による `src/adapters/` のみに限る。このスキルでは `openapi/` と `src/adapters/gen/` を読取専用にする。
