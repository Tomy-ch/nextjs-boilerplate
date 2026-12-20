> **このファイルは [`page.screen.md`](page.screen.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `page.screen.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `page.screen.md` だけです。このファイルは人間が読むための翻訳です。

# `/privacy` プライバシーポリシー（画面要件）

> 機能要件は [`page.function.md`](page.function.ja.md)。

入力した情報がどこに残るかを説明する画面。

## 一般的な体裁を採らない

起動方式ごとに保存先を説明し、自分がどれに当たるかを利用者が判断できるようにする。

同梱サンプルが表示する説明は [サイト案内のREADME](../../../../../src/features/site-info/README.ja.md#同梱サンプルのプライバシー表示) が持つ。 <!-- sample:line -->

## 偽名を求める警告を先頭に置く

3 通りの説明を読み終えてから書いても、既に入力した後になる。冒頭に `destructive` の警告として
置き、氏名・住所・電話番号・メールアドレスに実在しない値を入れるよう求める。

## そのほか

記述対象のサイトに当てはまる追跡と第三者提供の扱いを説明する。

## 関連

- 実装 `src/features/site-info/privacy/` — [README](../../../../../src/features/site-info/README.ja.md)
- [`/terms`](../terms/page.screen.ja.md) が同意条件と免責を持つ
