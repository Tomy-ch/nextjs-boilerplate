> **このファイルは [`SKILL.md`](SKILL.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `SKILL.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> スキルとして読み込まれるのは `SKILL.md` だけです。このファイルは人間が読むための翻訳です。

# All Version Upgrade

1. `AGENTS.md`、`docs/rules.md`、ADR 0001・0003・0004・0110・0150・0153、対象の README と各ピン群の手順を読む。`make -s base-branch` でベースを解決する。既存 PR ではそのベースを優先し、feature ブランチで作業する。
2. 現在のツリーと各検出器から、`mise.toml`、setup action にある mise 本体の pin、全 pnpm importer、外部 Actions、管理対象イメージの直接宣言を列挙する。lockfile の推移依存や解決済み SHA・digest は独立候補にしない。全 lockfile の脆弱性を更新前に記録する。
3. 各ピンの現在値、安定版の最新値と適格な最新値、公開日・適格日、クールダウンと trust policy、`eligible`・`fresh`・`current`・`held`・`unresolved` の理由を示す。最新が新鮮でも古い適格版を探すが、現在の pin 以下には戻さない。適格な目標は現在値より新しい版に限る。日付を推測せず、解決失敗を免除としない。advisory が指定するパッケージには `$dep-vuln-upgrade` の最小安全修正を適用する。
4. 新鮮な厳密バージョンについて `$supply-chain-triage` の任意の読み取り調査を、既定では選択せず提示する。調査結果だけでは採用できない。未選択の新鮮な版は保留する。
5. ベース、HEAD、観測時刻、厳密な現在値と目標値、対象ファイル、リリース根拠、クールダウン、解決結果と確認方法を `tmp/version-upgrade/plan.md` に記す。Actions の SHA とイメージの digest も確定する。同一 major の適格更新を項目付きの一群とし、major、注意を要する `0.x` minor、runtime line、新鮮版の例外は別々に選べるようにする。宣言変更前に厳密な採用対象の承認を得る。目標や根拠が変わったら再確認する。包括的な更新依頼は未提示候補、新規依存、例外の承認ではない。
6. 承認済みの項目を `$tools-upgrade`、`$node-upgrade`、`$actions-pin`、文書化された `images-pin` target、ADR 0004 に従う pnpm で適用する。setup action の mise 本体 pin は別途 `$repo-ops` に渡す。各担当手順の確認を省かない。npm の major ごとに PR を分ける。lockfile は pnpm で再生成する。生成ソースは編集しない。新鮮な推移依存、新規の直接依存、実行権限の予期しない変更があれば、その項目を止めて具体的に示す。
7. 更新後の全依存グラフの脆弱性と供給網の検査を更新前と比較する。対象のピン検査と frozen install を実行し、全体 gate は hook と CI に委ねる。採用・保留・未解決・残存脆弱性を厳密な版と適格日付きで報告する。このスキルでは stage、commit、push、PR 作成をしない。
