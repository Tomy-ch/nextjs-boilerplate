> **このファイルは [`README.md`](README.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `README.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `README.md` だけです。このファイルは人間が読むための翻訳です。

# UnloadGuard

## 用途

未保存のまま画面を離れようとしたときに、ブラウザへ標準の確認ダイアログを要求します。

## 役割と公開 component

| Component | 役割 |
| --- | --- |
| `UnloadGuard` | `beforeunload` を登録する client island です。何もレンダリングしません。 |

## 利用ケース

編集途中の form がある画面に置き、未保存のあいだ `when` を `true` にします。

## 確認を要求できる遷移

| 経路 | 確認 |
| --- | --- |
| リロード | 要求する |
| タブ / window を閉じる | 要求する |
| 外部サイトへの遷移 | 要求する |
| アプリ内の `Link` 遷移 | ❌ [`NavigationGuard`](../navigation-guard/README.ja.md) が扱う |
| アプリ内の browser の戻る / 進む（同一 document 内の履歴移動） | ❌ どちらでも塞げない |

ダイアログの表示には事前にページを操作している必要があります。一部のモバイルでの終了操作ではイベントが発火しません。[MDN の使用上の注意](https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeunload_event#usage_notes)を参照してください。

`beforeunload` が対象にするのは文書のアンロードです。アプリ内の `Link` 遷移は同じ文書内で行われます。アプリ内の戻る / 進むは同一 document 内の履歴移動であり、`beforeunload` の対象外です。

## 責務境界

未保存かどうかの判定、保存処理、フォームの値は持ちません。呼び出し元が `when` として渡します。

確認の文言と見た目は browser が持ち、変更できません。仕様上 `beforeunload` のメッセージは無視されるため、このコンポーネントは文言を受け取りません。「何が失われるか」を伝えるのは画面側の役割で、未保存であることは form の近くに表示します。

## Storybook とテスト

Storybook は未保存になると確認が登録される編集 form と、`when` が false の状態を確認します。テストは何もレンダリングしないこと、`when` の真偽で離脱の確認が切り替わること、`when` が false へ変わったときと unmount 時に確認を解除することを確認します。

`beforeunload` は browser が確認 dialog を出すため、Storybook 上で挙動を見るにはリロードやタブを閉じる操作が要ります。テストでは `beforeunload` を dispatch し、`defaultPrevented` で登録の有無を判定します。
