> **このファイルは [`README.md`](README.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `README.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `README.md` だけです。このファイルは人間が読むための翻訳です。

# PullToRefresh

## 用途

画面の上端から引き下げて、いまの route を取り直します。ブラウザーが主ポインターを coarse と判定したときに有効になります。

## 役割と公開 component

| Component | 役割 |
| --- | --- |
| `PullToRefresh` | 引き下げを受け付け、実行の域を超えたら `router.refresh()` を呼びます。目印のレンダリングも持ちます。 |

`PULL_STATE`・`TRIGGER_DISTANCE`・`RESISTANCE`・`MAX_DISTANCE`・`APPEAR_DISTANCE` は `pull-to-refresh.definition.ts` が owner です。引き下げの観測は `use-pull-gesture.ts` が持ちますが、公開 API ではありません。

## 利用ケース

レイアウトシェルへ一度だけ置きます。`AppShell` が内部で mount しているため、通常は呼び出し側が意識する必要はありません。

何を取り直すかは知りません。`router.refresh()` はサーバーに現在の route をレンダリングし直させるだけなので、どの画面に置いても同じ意味になります。画面ごとの再取得の中身はそれぞれの画面が持ちます。

## 設計

- **ブラウザーデフォルトの引き下げ更新は、このコンポーネントが載っている間だけ止めます。** 静的な CSS に `overscroll-behavior` を書くと、このコンポーネントを載せていないページでもデフォルトが消え、引いても何も起きない状態が残ります
- **`router.refresh()` は影響を受けない Client Component の状態を保ちます。** key が変わった Client Component はマウントし直されます
- **進行の判定は `useTransition` に委ねます。** `router.refresh()` は完了を返さないため、自前で時間を決めて畳むと実際の取得とずれます
- **modal が開いているときに引き始めた操作は無視します。** 判定は modal の 2 通りの名乗り方 —— 面が `aria-modal` を立てる形と、背面を `aria-hidden` / `inert` で閉じる形 —— の両方を見ます。どちらも ARIA の語彙であって、特定の overlay ライブラリのマーカーではありません。片方だけでは効きません。同梱の overlay が使う Radix は後者しか採らず、`aria-modal` を出しません。背面が閉じているかは `main` を起点に見ます。触れた要素から辿ると、装飾のアイコンに付く `aria-hidden` を modal と取り違えます
- **初回描画では目印を出しません。** hydration 後にブラウザーで `(pointer: coarse)` を判定し、タッチ操作を監視するか決めます。目印は通常のレイアウトの外に配置するため、画面の配置は動きません

## 注意

**読み進める一覧を持つ画面では、取り直しても表示が変わらないことがあります。** 積み上げた結果を client state に持つ実装では、サーバーが返す最初のページが差し替わっても state が入れ替わらないためです。取り直しを反映させる側は、取得結果からキーを作って積み上げを捨てる必要があります。

**iOS の `overscroll-behavior` の効き方は端末差があります。** 実機での確認が要ります。
