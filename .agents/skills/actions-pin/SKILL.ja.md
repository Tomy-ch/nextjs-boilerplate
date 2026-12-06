> **このファイルは [`SKILL.md`](SKILL.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `SKILL.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> スキルとして読み込まれるのは `SKILL.md` だけです。このファイルは人間が読むための翻訳です。

# Actions Pin

1. workflow・composite action の参照を .github/actions-pin.toml と照合する。
2. 既定は現行メジャー、隔離期間14日。
3. 対象メジャーのうち期間を満たした可動タグ、次に最新の適格な固定リリースを選び、候補がなければ保留する。
4. メジャー更新では入力を比較し、タグ・SHA・経過日数・理由を提示する。
5. 承認後にタグコメントを編集し、AI ラッパーで actions-pin-resolve、actions-pin-apply、actions-pin-check を実行する。
6. 移動したタグの例外は個別に根拠を確認する。
