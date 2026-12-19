> **このファイルは [`README.md`](README.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `README.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `README.md` だけです。このファイルは人間が読むための翻訳です。

# FeedbackState

## 用途

loading / empty / error / success の表示状態を一貫して伝えます。

## 役割と公開 component

| Component | 役割 |
| --- | --- |
| `FeedbackState` | `loading`、`empty`、`error`、`success` に対応する見出し・説明を表示する view state component です。補助操作は呼び出し元がこの部品の前後に合成します。 |

## 利用ケース

画面全体または局所領域で、次に取れる行動を伴う状態表示が必要な場面に使います。

## 責務境界

状態判定・再試行・遷移・業務文言は feature が props として渡します。empty 専用コンポーネントを別に増やしません。

領域や画面全体の状態を扱うコンポーネントです。局所的な処理中表示は `Spinner`、最終コンテンツの形状が分かる待機は `Skeleton` を使い、このコンポーネントをネストしません。`role="status"` / `alert` と `aria-live` を自身が持つため、状態を読み上げる責務はここに集約します。`loading` のアイコンは内部で `Spinner` を装飾として使っており、`prefers-reduced-motion` 時は回転を停止します。

## Storybook とテスト

Storybook は各状態を、テストは状態ごとの表示と a11y を確認します。
