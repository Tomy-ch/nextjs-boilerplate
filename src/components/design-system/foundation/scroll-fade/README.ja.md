> **このファイルは [`README.md`](README.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `README.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `README.md` だけです。このファイルは人間が読むための翻訳です。

# ScrollFade

## 用途

スクロールする領域の端をぼかし、続きがあることを示す CSS 基盤です。React component は公開しません。

| utility | 方向 |
| --- | --- |
| `scroll-fade-x` | 横 |
| `scroll-fade-y` | 縦 |

## いつ使うか

**意図的に scrollbar を消した領域に使います。** [scrollbar](../scrollbar/README.ja.md) は表示中に範囲と位置を示します。標準の scrollbar が現れるタイミングはブラウザーと OS の設定で決まります。

要るのは `scrollbar-none` を当てた領域です。そこでは続きがあることを示す手掛かりが他にありません。`AttachmentGroup` がこれに当たります。

```tsx
<ScrollArea aria-label="…" className="scroll-fade-x flex gap-3 scrollbar-none" orientation="horizontal">…</ScrollArea>
<ScrollArea aria-label="…" className="scroll-fade-y flex flex-col gap-3 scrollbar-none">…</ScrollArea>
```

スクロールする領域は keyboard だけで操作するユーザーも到達できる必要があるため、`overflow-*` を直接当てず [`ScrollArea`](../../container/scroll-area/README.ja.md) へ当てます。

収まりきる領域に付けても端の飾りにしかなりません。溢れうる領域にだけ付けます。

## 挙動

端に着いた側のぼかしは外れます。先頭では手前の端がぼけず、末尾まで送ると先の端のぼかしが外れるため、scrollbar が無くても「先頭に居る」「まだ続く」が端の見た目だけで判ります。

追従には scroll-driven animation を使い、`@supports` で囲っています。使えない環境では両端をぼかした状態で止まります。続きが無いのにぼけるより、続きがあるのに手掛かりが無いほうが困るため、そちらへ倒しています。

ぼかし幅は `--scroll-fade-size` で、デフォルトは 6（`--spacing` 換算）です。

## 2 方向は重ねられません

`scroll-fade-x` と `scroll-fade-y` を同じ要素へ付けても、両方向はぼけません。どちらも `mask-image` を使うため、後に効いたほうだけが残ります。両方向へスクロールする領域には使わないでください。

## 実装上の制約

端ごとのぼかし量は長さではなく **0〜1 の比**で持ちます。長さそのものを keyframe で動かすと値に `var()` を含むことになり、登録済み custom property の keyframe として解決されず、animation ごと無効になります。比なら keyframe を定数だけで書けるため、ぼかし幅は utility 側の 1 か所に残せます。

## 責務境界

スクロール領域そのもの、scrollbar を消すかどうか、中身の並べ方は持ちません。付けるかどうかを呼び出し元が決めます。

## Storybook

横と縦それぞれについて、scrollbar を消した場合と scrollbar がある場合を並べ、どこで使うべきかを比べられるようにしています。収まりきる場合も置いています。
