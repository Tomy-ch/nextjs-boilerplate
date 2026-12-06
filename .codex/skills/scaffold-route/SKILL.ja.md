> **このファイルは [`SKILL.md`](SKILL.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `SKILL.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> スキルとして読み込まれるのは `SKILL.md` だけです。このファイルは人間が読むための翻訳です。

# Scaffold Route

1. 要素、route path、既存 adapter 関数、呼出し元を特定する。ADR 0025、`src/app/README.md`、`src/app/api/README.md`、`architecture.ts`、`docs/playbook.md` の該当行を読む。必要な adapter がなければ先に `$scaffold-adapter` を使う。
2. その資料から entry point が必要か判断する。server 描画の画面は handler を介さず feature から adapter を呼べる。principal の断言が不要な action は feature に置く。page と layout は `$new-feature` に渡す。ここで扱わない要素なら根拠を示して止める。
3. 該当する全 `## Audit Criteria` 行と `forbidden` tag に対する計画を作り、除外した行と理由も示す。path、export、adapter、test を列挙して書き込み前に確認する。
4. 新しい `route.ts` または `actions.ts` だけを `src/app/` に書く。handler は入力を検証し adapter に委譲し、README 指定の response helper を使う。raw fetch と業務判断を置かない。app-level action は export ごとに最初の操作として principal を断言し、その前に入力の解析、adapter の呼出し、mutation をしない。comment と依存を増やさず、必要な判断なしに利用者に見える要素を消さない。
5. ファイルを計画と照合する。新しい handler 境界を `$context-map` 用に報告する。handler には `$scaffold-integration-test`、単独の action には `$scaffold-test` を使う。`$scaffold-slice` からの action の unit pass は共通 test step に任せる。単独実行では最後に `$settle-comments` を使い、slice 実行では統括に任せる。commit しない。
