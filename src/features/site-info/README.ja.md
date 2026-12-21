> **このファイルは [`README.md`](README.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `README.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `README.md` だけです。このファイルは人間が読むための翻訳です。

# site-info

このサイト自身について説明する画面スライスです。

## 受け入れるもの

- サイトの目的・構成・動かない範囲の説明
- 入力した情報の保存先の説明
- 閲覧の同意条件と免責
- この 3 画面のルート宣言

## 受け入れないもの

- 取得。どの画面も閲覧者によって内容が変わりません
- 他 feature への直接依存

## Route と契約

| Route | 仕様書 | 認証 |
| --- | --- | --- |
| `/about` | [`screen`](../../../docs/spec/route/site-info/about/page.screen.ja.md) / [`function`](../../../docs/spec/route/site-info/about/page.function.ja.md) | 不要 |
| `/privacy` | [`screen`](../../../docs/spec/route/site-info/privacy/page.screen.ja.md) / [`function`](../../../docs/spec/route/site-info/privacy/page.function.ja.md) | 不要 |
| `/terms` | [`screen`](../../../docs/spec/route/site-info/terms/page.screen.ja.md) / [`function`](../../../docs/spec/route/site-info/terms/page.function.ja.md) | 不要 |

**operationId は使いません。** 取得を持たないためで、契約が増えても変わりません。

## 状態とデザイン参照

| 画面 | 状態 | story |
| --- | --- | --- |
| 3 画面 | success | 画面まるごとの story は置いていない（下記） |
| フッターの導線 | デフォルト | `Features/SiteInfo/RepositoryLinks/Default` |
| | 補足を開いた | `Features/SiteInfo/RepositoryLinks/WithHoverCard` |

**取得が無い画面は状態を 1 つしか持たないため、画面の story を置いていません。**置いても
`Default` 1 本になり、story が増えた分だけ VRT の実行時間だけが伸びます。3 画面の見た目は
E2E の画面比較が受け持ちます（`e2e/lib/screens.ts` に `about` / `privacy` / `terms` があります）。

## 構成

| ファイル | 役割 |
| --- | --- |
| `facade/paths/` | 3 つのルート。別 feature が導線を持つため facade へ出す（マイページ: about / privacy、トップの断り書き: terms） |
| `repositories.ts` | このサイトを構成しているリポジトリ。導線とカードが同じ表を読む |
| `about/view.tsx` | 何のためのサイトか・何で出来ているか・何が動かないか |
| `privacy/view.tsx` | 入力した情報がどこに残るかを、起動のしかたごとに説明する |
| `terms/view.tsx` | 閲覧の同意・セキュリティ上のリスク・サービスの提供条件・免責 |
| `ui/site-footer/` | ユーザー向けのレイアウトシェルが出すフッター。レイアウトシェルが 2 つあるので中身はここが 1 つだけ持つ |
| `ui/repository-links/` | フッターへ置く 2 リポジトリへの導線。説明は補足として HoverCard に載せる |
| `ui/repository-cards/` | このサイトについて に置く、リポジトリ 2 つの説明 |
| `ui/repository-supplement/` | それぞれの目的とできることを畳んだ面 |

## 依存カーネル

| カーネル | 用途 |
| --- | --- |
| `components` | 文章を並べる器（見出し・カード・畳める面・HoverCard） |
| `observability` | レンダリングを span に載せる |

取得を持たないため `adapters` を引きません。`model` も持ちません —— 表示するのは自分が持つ
文面だけで、feature をまたいで共有する表示モデルがありません。

## Action 戻り値契約

なし。この 3 画面に操作がありません。

## テスト観点

- [ ] 免責が利用規約だけに出る（「このサイトについて」に写っていない）
- [ ] フッターの導線が、補足を読めなくても行き先の判る文言を持つ

## 運用

- **3 つとも静的にレンダリングします**。取得を持たず、内容が変わるのはコードを書き換えたときだけです
- **保護の対象にしません**。免責も保存先も、ログインする前・入力する前に読めなければ意味を
  持ちません
- **偽名を求める警告を先頭に置きます**。3 通りの説明を読み終えてから書いても、既に入力した
  後です
- **トップの断り書きとは役割を分けます**。あちら（`features/home` の `SampleNotice`）は
  「実在の取引と取り違えられない」ことと利用規約への導線だけを担って短く保ち、詳しい説明は
  ここが持ちます
- **設計上の呼び名をユーザー向けの文面に出しません**。レイヤーの分け方や責務の所在は、このサイトを
  触りに来たユーザーの判断材料になりません。読みたい人はリポジトリへ行くので、フッターの導線で
  足ります
- **免責は利用規約だけが持ちます**。「このサイトについて」と 2 か所に置くと、片方だけ直した
  状態を作れます
- **リポジトリの説明を HoverCard にしか置きません**。常時出すとフッターが本文と同じ量の文字を
  持ちます。押した先が何かはボタンの文言だけで判るようにしてあるので、補足を読めなくても
  導線としては成立します

<!-- sample:begin -->
## 同梱サンプルのプライバシー表示

[サンプルのプライバシーページ](privacy/view.tsx) では、ローカルのバックエンド、モック応答、公開サンプルの場合を分け、利用者が自分に当てはまる説明を選べるようにします。ポリシーを公開する前に、実際の配備先での保存先、保持条件、計測設定と、画面の説明が一致することを確かめます。

<!-- sample:end -->

## 関連する ADR

- [0008](../../../docs/adr/0008-frontend-responsibility.ja.md) — レイヤーの責務と import 境界。他 feature へ貸すものを `facade/` に出す
- [0019](../../../docs/adr/0019-routing-rendering-strategy.ja.md) — レンダリング戦略。取得を持たない面を静的に配る
- [0028](../../../docs/adr/0028-ui-component-interaction-seam.ja.md) — 操作の a11y シーム。補足を読めなくても導線が成立する条件
