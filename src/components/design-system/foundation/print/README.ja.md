> **このファイルは [`README.md`](README.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `README.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `README.md` だけです。このファイルは人間が読むための翻訳です。

# Print

## 用途

紙とその代替（PDF 保存）へ出したときの体裁を定める CSS 基盤です。React component は公開しません。

拡張点（`print:` variant / `@media print`）は ADR [0026](../../../../../docs/adr/0026-styling-system.ja.md) が定め、この基盤はその最小実装です。

## 何を持つか

| 対象 | 内容 |
| --- | --- |
| 紙面 | 綴じ代を見込んだ余白（`@page { margin: 16mm }`） |
| 見出し | 直後の改ページを避ける（`break-after: avoid`） |
| 段落 | 改ページの前後にそれぞれ 3 行以上を残すよう指定する（`orphans` / `widows`） |
| 表 | 繰り返す見出しを `table-header-group` で指定し、行の途中の改ページを避ける |
| 図 | 途中の改ページを避ける |

## 使い方

紙に出す / 出さないは呼び出し元が指定します。

```tsx
<nav className="print-hidden">…</nav>
<p className="print-only">出力日: {printedOn}</p>
<div className="print-color-keep bg-primary" style={{ width: "62%" }} />
```

| utility | 挙動 |
| --- | --- |
| `print-hidden` | 画面には出て、紙には出ない |
| `print-only` | 画面には出ず、紙にだけ出る |
| `print-color-keep` | 印刷でも面の色を保つようブラウザーに指定する |

`print-hidden` を tag で自動判定しないのは、**何が操作で何が内容かが画面ごとに違う**ためです。`nav` の中に印刷したい情報があることも、`div` が操作の塊であることもあります。

`print-only` の用途は、画面では link や操作で辿れていた情報を紙で補うことです。宛先の URL、出力日時、ページの出典などが該当します。

`print-color-keep` を付けるのは、グラフの帯のように **色そのものが情報を担う面だけ**です。ブラウザーは背景を省くことがあり、ユーザーの印刷設定が色の指定より優先されます。[MDN の使用上の注意](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/print-color-adjust#usage_notes)。

## 責務境界

何を印刷するかは持ちません。画面の構造、業務内容、印刷の実行（`window.print()`）はいずれもこの外側です。

PDF をサーバーで組む場合は backend の責務です（ADR [0036](../../../../../docs/adr/0036-backend-role-separation.ja.md)）。ここが担うのは印刷可能な HTML と CSS を出すところまでで、その先は境界として切ります。

## 配色

**印刷は画面の配色に関わらず、常にデフォルト（light）の配色になります。** これは印刷側で色を上書きしているのではなく、デフォルト以外の theme が `screen` に限定されているためです（token の生成側が持つ）。

暗い配色のまま印刷すると、背景を出す設定では紙が一面黒く塗られ、出さない設定では白い紙に薄い文字が残ります。どちらも読めないため、印刷ではデフォルトの配色へ落とします。

## Storybook

印刷しない要素と印刷にだけ出る要素、紙をまたぐ表、見出しと段落の分断を確認します。画面上では差が見えないため、各 story に印刷プレビューを開くボタンを置いています（ボタン自体は `print-hidden` なので紙には出ません）。

印刷の実行はこの基盤の責務ではないため、ボタンは story 側にだけあります。
