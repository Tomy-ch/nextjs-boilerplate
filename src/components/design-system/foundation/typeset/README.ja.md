> **このファイルは [`README.md`](README.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `README.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `README.md` だけです。このファイルは人間が読むための翻訳です。

# Typeset

## 用途

sanitizer 済みの Markdown / HTML を一定の組版 rhythm で表示します。

## 役割と公開 class

| Class | 役割 |
| --- | --- |
| `.typeset` | HTML 要素へ共通の組版 rhythm を適用する起点です。 |
| `.typeset-<preset>` | font、size、leading、flow を文脈ごとに上書きする preset です。 |
| `.not-typeset` / `[data-not-typeset]` | 指定した要素とその配下を Typeset の要素セレクタの適用範囲から外します。 |
| `.typeset-scroll` | 横に収まらない table などを横スクロール可能にする wrapper です。 |

`typeset.css` がこれらを定義する CSS foundation で、Story は `Foundation/Typeset` に置きます。

## 利用ケース

記事、ドキュメント、ストリーミング表示など、HTML 要素の組版を共通化する場面で renderer の外側へ付与します。

## 責務境界

renderer・sanitizer・最大幅・業務コンテンツを持ちません。安全な HTML と layout は呼び出し側が所有します。

## Storybook とテスト

Storybook は見出し・段落・表・preset を確認します。CSS foundation のため表示検証は Storybook で行います。
