> **このファイルは [`README.md`](README.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `README.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `README.md` だけです。このファイルは人間が読むための翻訳です。

# Scrollbar

## 用途

スクロールする面すべてに共通する scrollbar の見た目を、一箇所で定めます。局所スクロール領域では、scrollbar が「ここは別途スクロールする領域である」ことを示す手掛かりになります。

## 役割と公開 component

公開する React component はありません。`scrollbar.css` が `:root` へ宣言する CSS 基盤です。`globals.css` から import しており、利用側の指定は要りません。

| 宣言 | 役割 |
| --- | --- |
| `scrollbar-width: thin` | scrollbar の太さを揃えます。 |
| `scrollbar-color` | thumb を `muted-foreground`、track を透明にします。 |

## 利用ケース

- ページ本体のスクロール
- `ScrollArea` による局所スクロール領域
- `textarea` / `pre` / `overflow` を持つ任意の要素

いずれも個別の指定は不要です。

## 責務境界

`scrollbar-color` と `scrollbar-width` は**継承プロパティ**です。`:root` で一度宣言すれば配下のスクロール面すべてへ行き渡るため、component ごとには持たせません。component 側で指定すると、同じアプリの中で場所ごとに scrollbar の見た目が割れます。

CSS は細いスクロールバーと控えめな色のつまみを指定します。重ねて表示するか、いつ表示するかはブラウザーと OS が
決めます。表示中のつまみは、スクロール位置と範囲を伝えます。

対応していないブラウザーでは browser デフォルトの scrollbar がそのまま使われます。表示が消えたり誤った状態を示したりはせず、現状から退行しません。

スクロール位置の保持、末尾検知、追加読み込みは持ちません。領域の大きさと方向は `ScrollArea` の担当です。

`html` の [`scrollbar-gutter: stable`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scrollbar-gutter) は、
classic スクロールバーを使うブラウザーで余白を確保します。オーバーレイがページのスクロールを止めた際も、折り返し位置が
ずれません。局所スクロール領域にも同じ余白が必要なら、その領域に指定します。

## Storybook とテスト

Storybook は `ScrollArea` による局所スクロール、`textarea` と `pre` という native 要素、横方向のスクロールで、同じ見た目が指定なしに及ぶことを確認します。

CSS のみで JavaScript を持たないため、単体テストは置いていません。scrollbar のレンダリングは browser と OS が担い、jsdom では再現できません。
