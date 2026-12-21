> **このファイルは [`README.md`](README.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `README.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `README.md` だけです。このファイルは人間が読むための翻訳です。

# AdminShell

## 用途

管理画面の外枠を組みます。脇の導線一覧・header・skip link・`main` をまとめ、どの管理画面でも同じ位置に置きます。

## 役割と公開 component

| Component | 役割 |
| --- | --- |
| `AdminShell` | 脇の導線一覧 / header / skip link / `main` を持つ外枠です。 |
| `AdminShellNav` | まとまりごとに導線を並べ、いま開いている画面にマーカーを付ける一覧です。 |
| `AdminShellMenu` | `lg` 未満で脇の一覧を畳む overlay です。 |
| `AdminShellNavToggle` | 脇の一覧を畳む・開く操作です。 |
| `AdminShellNavStateProvider` / `useAdminShellNav` | 脇の一覧の開閉を持ち、外枠の属性として出します。 |

`admin-shell.definition.ts` は、導線とそのまとまりの型（`AdminShellNavItem` / `AdminShellNavGroup`）と、`main` の `id` と header の高さを持ちます。

## 利用ケース

管理側の route group の layout で一度だけ使います。レイアウトシェルをどこに mount するかは [0013](../../../../docs/adr/0013-layout-shell-mount.ja.md) が決めます。

現在地までの階層は `breadcrumb` へ渡します。位置はレイアウトシェルが持ち、中身は渡す側が組みます。

## 責務境界

ユーザー向けの [`AppShell`](../app-shell/README.ja.md) とは別のレイアウトシェルです。1 枚にまとめると、見せる相手で導線を差し替える分岐をレイアウトシェルの中に抱えます。

デスクトップとモバイルの header には同じ固定値（`ADMIN_SHELL_HEADER_HEIGHT`）を使います。ブラウザーで寸法を測れるようになる前から、サーバー描画で必要な高さを確保できます。導線が折り返したり、行数が可変になったりしたときは固定高さを見直します。

導線を横ではなく脇へ置くのは、増える方向が縦だからです。管理の操作は対象ごとに増え、横並びの header は増えるたびに畳む幅が上がります。

脇に一覧を常設するのは `lg` 以上だけで、それ未満は `AdminShellMenu` の overlay へ畳みます。タブレットの縦持ちは `md` 以上 `lg` 未満に集中しており、そのバンドで脇に幅を割くと本文に残る幅がモバイルとほとんど変わらないためです。

**`main` は幅を絞りません。** 読み幅と左右余白は [`ContentContainer`](../content-container/README.ja.md) の責務です。

管理の系統（`data-surface`）はこのレイアウトシェルが名乗ります。配下のコンポーネントは token を引き直すだけで、改修は要りません。

`headerActions` と `navFooter` の中身は知りません。ユーザー向け画面へ戻る導線もその 1 つで、レイアウトシェルは行き先を持ちません。

レイアウトシェルは紙に出しません。

`AdminShell` は Server Component のままです。開閉の状態・脇の一覧・開閉の操作・overlay が hydration を要する client island です。

## Storybook とテスト

Storybook（`Layout/AdminShell`）はデフォルトの構成、脇の一覧を畳んだ状態、まとまりを畳んだ状態、一覧の下端に要素を置いた構成、階層を置いた構成、tablet と mobile の viewport、それぞれで overlay を開いた状態を確認します。テストは本文が `main` に入ること、skip link の飛び先、サイト名と管理側の名称の行き先、導線と下端・header の要素、階層の区画を中身が空なら残さないこと、開閉と、畳んでも導線がレイアウトシェルから消えないことを確認します。
