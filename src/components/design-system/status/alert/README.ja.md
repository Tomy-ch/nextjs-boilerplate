> **このファイルは [`README.md`](README.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `README.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `README.md` だけです。このファイルは人間が読むための翻訳です。

# Alert

## 用途

注意、失敗、ユーザーが次に取る行動を文脈内で伝えます。

## 役割と公開 component

| Component | 役割 |
| --- | --- |
| `Alert` | `role="alert"` を持つ通知全体です。`variant` で通常・warning・destructive の見た目を選びます。 |
| `AlertTitle` | 通知内容を短く要約する見出しです。 |
| `AlertDescription` | 詳細、影響、次に取る行動を置く領域です。 |

## 利用ケース

すぐに注意が必要な失敗など、操作中に現れる重要な通知に使います。後から表示されたアラートは、多くのスクリーンリーダーが読み上げます。初期表示の情報はページの読み順に置き、ライブ通知がなくても読めるようにします。[WAI-ARIA Authoring Practices Guide](https://www.w3.org/WAI/ARIA/apg/patterns/alert/)。

## 責務境界

Server Component として表示だけを担います。状態判定、取得、再試行、dismiss、業務文言は feature が所有します。ユーザーの操作を必要とする失敗は、必要な link や Button を `AlertDescription` へ合成します。

## Storybook とテスト

Storybook は通常・warning・destructive・補助操作を、テストは `alert` の意味論・variant・a11y を確認します。warning は注意喚起、destructive は処理失敗に使い、薄い背景・見出し・アイコンを組み合わせて、色だけに依存せず意味を伝えます。
