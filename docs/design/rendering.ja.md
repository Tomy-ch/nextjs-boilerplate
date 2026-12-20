> **このファイルは [`rendering.md`](rendering.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `rendering.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `rendering.md` だけです。このファイルは人間が読むための翻訳です。

# レンダリングの読み方

この文書は、Next.js App Router のレンダリングについて**間違えやすいところ**だけを集めたものである。何をどこでレンダリングするかの方針は [ADR 0019](../adr/0019-routing-rendering-strategy.ja.md)（ルーティング / レンダリング戦略）が、コンポーネント内部の書き方は [ADR 0021](../adr/0021-react19-rendering-api.ja.md)（React 19 レンダリング API）が持つ。ここはその手前で、**用語の意味を取り違えたまま設計してしまうこと**を防ぐために置く。

判断に迷ったら ADR を優先する。この文書は説明であって規約ではない。

## 用語

この 5 つを取り違えると、以降の議論が全部ずれる。

| 語 | 意味 | よくある取り違え |
| --- | --- | --- |
| **Server Component** | サーバーでだけ実行され、ブラウザーへコードが送られないコンポーネント。App Router のデフォルト | 「速いコンポーネント」ではない。実行場所の話 |
| **Client Component** | `"use client"` を持つファイルから始まるコンポーネント。ブラウザーへコードが送られ、操作を受け付ける | **「サーバーでレンダリングされない」ではない**（後述） |
| **SSR** | サーバーで HTML を組み立てて返すこと | Server Component 専用の仕組みではない。Client Component も対象 |
| **hydration** | 返ってきた HTML に、ブラウザー側で event handler を取り付けて操作可能にすること | HTML を作り直すことではない。既にある DOM に紐付けるだけ |
| **RSC Payload** | Server Component をレンダリングした結果の直列表現。HTML とは別に配られ、ブラウザー側がツリーを突き合わせるのに使う | HTML の別名ではない |

**Client Island** は正式な用語ではなく、「ほぼサーバーでレンダリングされた画面の中に、操作のために埋め込まれた小さい Client Component」を指す通称である。このリポジトリではこの形をデフォルトにしている。

## 1 リクエストで起きること

順序を押さえると、後の誤解がほとんど消える。

1. サーバーが **Server Component** をレンダリングし、結果を **RSC Payload** にする
2. サーバーが **Client Component もレンダリングして**、Payload と合わせて **HTML** を組み立てる
3. ブラウザーが HTML を表示する。**画面はここで既に見えている**
4. ブラウザーが RSC Payload でツリーを突き合わせる
5. ブラウザーが JavaScript で **Client Component だけを hydration** する。**ここで操作可能になる**

**2 が最大の分かれ目である。** Client Component もサーバーで HTML になる。`"use client"` は「サーバーでレンダリングするな」という意味ではない。

### 3 の時点で何が見えているか

**Server Component の結果も Client Component の結果も、両方すでに見えている。** 欠けているのは見た目ではなく反応で、ボタンはレンダリングされているが押しても何も起きない、という状態である。

例外は 2 つある。

- **Suspense の中でまだ解決していない部分**は fallback（ローディング表示）が出ている。中身も同じくサーバーがレンダリングするが、届く時刻が後になる
- **ブラウザーにしか分からない値に依存する分岐**は、サーバー側の姿でレンダリングされている。画面幅・ポインターの種類・`window` の有無がこれにあたる（後述）

この 2 つを除けば、**JavaScript が 1 行も動いていない時点で画面は完成している**。検索する側や、通信が細くて JavaScript の到着が遅れるユーザーが見るのはこの状態である。

## レンダリングする時点の違い

前セクションは「Server Component と Client Component が 1 リクエストの中でどう分担するか」だった。ここは別の軸で、**いつ・どの単位でレンダリングするか**を扱う。

3 つの軸が別物であることを先に押さえる。混ぜると議論が噛み合わない。

| 軸 | 問い | 値 |
| --- | --- | --- |
| どこで作るか | サーバーか、ブラウザーか | SSR / CSR |
| いつ作るか | build 時か、リクエスト時か | Static rendering / Dynamic rendering |
| どの単位で返すか | ページ丸ごとか、部分ごとか | 一括 / streaming |

**PPR が触るのは 2 つめと 3 つめであって、CSR / SSR ではない。** サーバーでレンダリングする話に閉じており、「ブラウザーでレンダリングするか」には関与しない。

### CSR — 比較のために置く（App Router のデフォルトではない）

```mermaid
sequenceDiagram
  participant B as ブラウザ
  participant S as サーバ
  B->>S: リクエスト
  S-->>B: ほぼ空の HTML
  Note over B: 画面は空のまま
  B->>S: JavaScript を取得
  Note over B: JavaScript が DOM を組み立てる
  B->>S: データを取得
  Note over B: ここで初めて中身が見える
```

**中身が見えるまでに JavaScript の到着とデータ取得を待つ。** App Router でこの形になるのは `ssr: false` を明示したときだけである。

### Static rendering — build 時にレンダリングして置いておく

```mermaid
sequenceDiagram
  participant D as ビルド
  participant S as サーバ / CDN
  participant B as ブラウザ
  D->>S: build 時にレンダリングした HTML を置く
  B->>S: リクエスト
  S-->>B: 置いてある HTML をそのまま返す
  Note over B: 中身は見えている。まだ操作できない
  B->>S: JavaScript を取得
  Note over B: hydration して操作可能になる
```

**リクエスト時にサーバーは何もレンダリングしない。** 速いが、build 時に決まらない情報は載せられない。

### Dynamic rendering — リクエストごとにレンダリングする

```mermaid
sequenceDiagram
  participant S as サーバ
  participant B as ブラウザ
  B->>S: リクエスト
  Note over S: このリクエストのためにレンダリングする
  S-->>B: 中身入りの HTML
  Note over B: 中身は見えている。まだ操作できない
  B->>S: JavaScript を取得
  Note over B: hydration して操作可能になる
```

**リクエスト固有の情報を載せられる。** 代わりに、レンダリングし終わるまで最初の 1 バイトも返せない。

### PPR — シェルを先に返し、ダイナミックホールを後から埋める

```mermaid
sequenceDiagram
  participant D as ビルド
  participant S as サーバ
  participant B as ブラウザ
  D->>S: build 時に静的なシェルをレンダリングして置く
  Note over D,S: 動的な部分は Suspense の位置でダイナミックホールにする
  B->>S: リクエスト
  S-->>B: 静的なシェルをすぐ返す。ダイナミックホールはローディング表示
  Note over B: シェルはもう見えている
  Note over S: ダイナミックホールの中身をこのリクエストのためにレンダリングする
  S-->>B: ダイナミックホールの中身を streaming で流し込む
  Note over B: ダイナミックホールが埋まる
  B->>S: JavaScript を取得
  Note over B: hydration して操作可能になる
```

**Static の「すぐ返せる」と Dynamic の「リクエスト固有の情報を載せられる」を 1 つの route の中で両立させる。** 引き換えに、**どこがシェルでどこがダイナミックホールかを決めるのが `<Suspense>` の位置**になる。前の 3 つでは書いても書かなくても届く時刻が変わらなかったものが、ここでは配信の形そのものを決める。

### 対称性

| | 最初の HTML が出るまで | リクエスト固有の情報 | 境界を決めるもの |
| --- | --- | --- | --- |
| CSR | JavaScript とデータを待つ | 載る | — |
| Static rendering | 待たない | 載らない | — |
| Dynamic rendering | サーバーがレンダリングし終わるまで待つ | 載る | — |
| PPR | 待たない | 載る | **`<Suspense>` の位置** |

**PPR だけが最後の列を持つ。** これが「Suspense が飾りから構造になる」ということであり、PPR の複雑さの出どころである。

## 間違えやすいこと

### `"use client"` は「CSR にする指示」ではない

`"use client"` が宣言しているのは、**client bundle に入る境界**である。レンダリングの場所ではない。

古い枠組み（サーバーで HTML を返す SSR か、空の HTML に JavaScript がレンダリングする CSR かの二択）で読むと、`"use client"` が「CSR 側へ倒す指示」に見える。App Router にその二択は無い。デフォルトは「サーバーで HTML を作り、操作の要る部分だけブラウザーで hydration する」の一本で、`"use client"` はその後半に参加するかどうかを決めているだけである。

**唯一の本物の CSR** は、`dynamic(..., { ssr: false })` のようにサーバーでのレンダリングを明示的に止めた場合である。これは意図して選ぶものであって、`"use client"` の一般的な帰結ではない。

### Client Component の下が全部 Client になるとは限らない

伝染するのは **module graph（import の連鎖）** であって、**画面の親子関係**ではない。

- **伝染する**: `"use client"` のファイルが `import` したもの、および直接レンダリングするコンポーネント
- **伝染しない**: `children` や props として**渡された**もの

渡されたものはサーバーでレンダリングされ、**レンダリング済みの結果**として Client Component に置かれる。Client Component はそれを import していないので、client bundle には入らない。

したがって「Server → Client → Server」のネストは成立する。Client Component に `children` のスロットを開け、そこへサーバーでレンダリングしたものを差す形がその実装である。

```tsx
// layout（Server Component）
<ClientShell>{children}</ClientShell>   // children はサーバで描かれたまま渡る
```

**確かめ方**: `curl` で初期 HTML を取り、中身が入っているかを見る。JavaScript を実行する前の状態が見えるので、SSR されたかどうかがそのまま判る。

### サーバーでしか分からないこと・ブラウザーでしか分からないことがある

画面幅・ポインターの種類・`window` の有無は、サーバーでは決められない。そこで **サーバー側の初期値**を決めておき、hydration の後に本当の値へ入れ替える形になる。

このリポジトリの [`capabilities/use-media-query.ts`](../../src/capabilities/use-media-query.ts) はサーバーで常に `false` を返す。つまり**初回の HTML は「一致していない側」の姿**であり、一致した側の姿は hydration の後に現れる。

この性質から、次の使い分けが出る。

- **本文の幅・順序が変わる出し分けには使わない**。hydration の前後で配置が動く。CSS の media query（Tailwind の `lg:` など）で行う（[ADR 0026](../adr/0026-styling-system.ja.md)）
- **押せる必要のある操作の有無にも使わない**。JavaScript が届くまで押せない操作ができる
- **使ってよいのは、DOM を残したままでは成立しないもの**（focus trap など）と、**現れても位置が動かないもの**

**この非対称は、レンダリングだけでなく「送られてきた値の読み方」にも及ぶ。** `datetime-local` の入力が運ぶのは
**時差を持たない壁時計**（`2026-09-01T09:00`）で、これを受信エンドポイントが `new Date()` に掛けると**実行環境の
時差**で解釈される。配備先はたいてい UTC なので、入力した人の時差との差ぶんだけずれた瞬間が保存される。
hydration の警告も型エラーも出ず、**保存された値だけが静かに間違う**。

どの時差で読むべきかを知っているのは入力した側だけなので、時差そのものを一緒に送るか、送信の前に
瞬間へ確定させる。server 側で裸の壁時計を `new Date()` に掛けない。

壁時計と時差の対で受ける受信エンドポイントは、**既に時差を持つ綴りを拒む**。`new Date` で読めるかだけを見る
検証はそれを通してしまい、壁時計として読み直せない綴りから意図と違う瞬間が確定する。

### hydration mismatch は偶発的ではない

サーバーがレンダリングした HTML とブラウザーがレンダリングした結果が食い違うと起きる。原因は 2 つある。

**1. サーバーとブラウザーで違う値を使った。** 典型は現在時刻、乱数、`window` 依存の値である。日時については [実装規約「表示と書式」](../rules.ja.md#formatting)が「server と client で異なる値を初期 render しない」を規約として持つ。

**2. React の外から DOM を書き換えた。** React が比べる相手は「サーバーが返した HTML」ではなく **hydrate する瞬間の DOM** なので、その前に誰かが属性を足すと、値が両側で同じでも食い違いとして報告される。書き換える主体は自分のコードとは限らない —— focus の閉じ込めや背面の inert 化を行うライブラリは、React を通さずに `document` へ直接手を入れる。

**2 は hydration が 1 回の commit で終わらないときに起きる。** hydration は Suspense 境界ごとに分かれ、境界の外は先に、中は後から hydrate される。先に hydrate されたアイランドの effect が、まだ hydrate されていない側の DOM を書き換えると、後からそこへ来た React が食い違いを見る。**アイランドが置かれた位置と、書き換える相手の位置が違う**ことが条件なので、値を揃えても消えない。

**直すには、書き換えを「相手が hydrate された後」へ送る必要がある。時計では送れない。** 実測で外れた手を挙げる —— `requestIdleCallback` は WebKit が持たず例外になる。`setTimeout` は早すぎる。`requestAnimationFrame` は背面 tab で発火しない。`startTransition` は `useSyncExternalStore` の更新が同期で走るため効かない。`load` は effect の時点で `readyState` が既に `complete` のことがある。**相手の側から「hydrate された」と言わせる**か、**書き換えられる相手そのものを、先に hydrate される
要素へ変える**かのどちらかになる。このリポジトリは後者を採り、画面本体を root layout がレンダリングする 1 要素で
包んでいる（`src/app/layout.tsx` の `app-root`）。

**確かめ方**: ブラウザーの console を見る。mismatch が起きていれば警告が出る。出ていなければ起きていない。

### Server Component は「速い」わけではない

Server Component の利点は、**そのコードがブラウザーへ送られないこと**と、**サーバー側の資源（設定・秘密・バックエンド接続）へ直接届くこと**である。実行そのものが速いわけではない。

逆に Client Component の代償は、**その分の JavaScript がブラウザーへ送られること**である。SSR が壊れることではない。したがって「Client Component にすると SSR が死ぬ」を心配する必要はなく、心配すべきは**送るコードの量**である。

### Server Action の `redirect()` は Route Handler へ遷移しない

Server Action の中で `redirect()` を呼ぶと、応答は「この URL へ移れ」という指示になり、**遷移を実際に行うのは client router** である。router が知っているのは route segment（`page.tsx`）であって Route Handler（`route.ts`）ではないため、**Route Handler を指した redirect は要求が一度も出ないまま URL だけが書き換わる。** 同一オリジンの絶対 URL にしても同じで、client router から見れば内部の遷移だからである。

副作用を起こしたあとに Route Handler へ渡す必要があるなら、Server Action ではなく**素の form 送信**（`<form method="post" action="/...">`）で受ける。ブラウザー自身が遷移するので、`Response.redirect` の連鎖も cookie の往復もそのまま通る。

代償は、素の送信が状態を持ち越せないことである。`useActionState` の戻り値に載る**項目ごとの誤りと送信中の表示は出ない**ので、失敗は URL の検索条件（`?error=...`）で戻すことになる。このリポジトリでは `/dev/session` の認可の往復がこの形を採っている（[`src/features/dev-session/paths.ts`](../../src/features/dev-session/paths.ts) の `DEV_AUTHORIZE_PATH`）。

**確かめ方**: Server Action から `redirect("/api/…")` を呼ぶ画面を開き、操作したあとに開発サーバーのログを見る。URL は変わっているのに、その `GET` が 1 行も出ない。

## このリポジトリでの現れ方

| レイヤー | デフォルト | 備考 |
| --- | --- | --- |
| `app/` の `page.tsx` / `layout.tsx` | Server | 薄いレイヤーに留め、取得と組み立ては `features` が持つ |
| `app/**/route.ts` | サーバーのみ | HTTP のエンドポイント。[ADR 0012](../adr/0012-app-layer-elements.ja.md) |
| `features/` | 原則 Server。操作の要る部分だけ Client Island | アイランドは小さく切り、レイアウトシェルは Server のまま保つ |
| `components/` | コンポーネントによる | 操作を持つコンポーネントは Client |
| `capabilities/` | Client | ブラウザーの能力を購読する hook。[ADR 0009](../adr/0009-capabilities-kernel.ja.md) |
| `stores/` | Client | 横断する client 状態。[ADR 0010](../adr/0010-stores-kernel.ja.md) |
| `adapters/server` | サーバーのみ | `server-only` を宣言している |
| `adapters/client` | Client | 同一オリジンへの薄い取得。[ADR 0011](../adr/0011-adapters-server-client-split.ja.md) |

**レイアウトシェルを Client にせず、アイランドを差す。** 横断的な操作を足したくなったとき、外枠そのものを `"use client"` にすると、外枠が import しているものが全部ブラウザーへ行く。外枠に props のスロットを開け、そこへ小さい Client Component を渡す形にすれば、外枠は Server のまま保てる。[`components/shell/app-shell`](../../src/components/shell/app-shell/) が `headerActions` / `sidebar` の口を持っているのはこのためである。

## 他に踏みやすい語

知らない語より、**知っている語が別の意味で使われている**ほうが危ない。以下は後者を優先して並べたものである。網羅ではなく、この構成を読むのに要るものに絞ってある。全語の定義は Next.js 同梱の用語集（`node_modules/next/dist/docs/01-app/04-glossary.md`）にある。

1 行では足りないものは「[表では足りない語](#表では足りない語)」で扱う。

### Server / Client

| 語 | 意味 | 取り違え |
| --- | --- | --- |
| `"use server"` | **`"use client"` の反対ではない。** client から呼べるサーバー関数を宣言するマーカー | 「このファイルはサーバーで動く」の意味だと読む。デフォルトでサーバーなので、そういう宣言は要らない |
| Server Function | `"use server"` を付けた非同期関数。client から呼べる | — |
| Server Action | Server Function のうち、form の `action` や Client Component の props として渡されたもの | Server Function との差は**呼ばれ方**だけ |
| Client Bundles | ブラウザーへ送られる JavaScript の塊 | Client Component の代償はここであって、SSR の可否ではない |
| `server-only` / `client-only` | 反対側へ import したらビルドを落とすマーカー | 実行を止めるものではなく、依存の混線を build 時に気付かせるもの |

### ルーティング

| 語 | 意味 | 取り違え |
| --- | --- | --- |
| Route Segment | URL の 1 階層に対応するフォルダー | — |
| Route Handler | `route.ts`。HTTP のエンドポイント | Pages Router の「API Routes」とは別物。同じ階層に `page.tsx` と共存できない |
| Proxy | `proxy.ts`。route に届く前に通るレイヤー | **Next 16 で `middleware.ts` から改称された。** 「middleware」で調べると旧名の情報に当たる |
| Parallel Route / Slot | `@name/` ごと独立してレンダリングされ、layout が props で受け取る枝 | 下記 2 つを踏みやすい |

**slot に対応する route を持たない画面では、直前の slot がそのまま残る。** `default.tsx` へ戻るのは
読み込み直したときだけで、画面を跨ぐ移動（soft navigation）では戻らない。したがって slot を足したら、
**その配下の全 route ぶんの slot を置く**。置かないと、保存を終えて一覧へ送られた先に前の画面の
slot が残る。

**slot は中身が空の画面にも要素を渡す。** 渡すのは「`null` を返す component」であって `undefined` では
ないため、layout 側の `slot === undefined` という判定は効かない。空のときに場所を空けたくないなら、
**レンダリングされた結果が空かどうか**で畳む（`empty:hidden` など）。

### レンダリングの決まり方

| 語 | 意味 | 取り違え |
| --- | --- | --- |
| Static rendering | build 時にレンダリングしておく | 明示的に選ぶものではない |
| Dynamic rendering | リクエストごとにレンダリングする | 同上。**使った API で自動的に決まる** |
| Runtime rendering | Dynamic rendering の別名 | **3 つめのレンダリング方式ではない。** 資料によって呼び名が揺れているだけ |
| Prerendering / Static Shell | 事前にレンダリングしてある部分。ブラウザーへ即座に返る | — |
| Streaming / Suspense boundary | レンダリングできたところから順に送る仕組みと、その区切り | — |
| Loading UI | Suspense が解決するまで出る表示。`loading.tsx` がこれにあたる | `loading.tsx` は「読み込み中の画面」ではなく、**そのセグメントに Suspense を敷く宣言**である |

### キャッシュ（名前が似ていて寿命が違う）

| 語 | 生存範囲 | 取り違え |
| --- | --- | --- |
| Memoization | **1 リクエストのレンダリング中だけ**。同じ `fetch` GET は自動で 1 回にまとまる。`fetch` 以外は React の `cache()` を使う | 「キャッシュした」と言うと次のリクエストにも残ると読まれる。残らない |
| Data Cache / Revalidation | **リクエストを跨いで残る**。`tags` を無効化して捨てる | 上と同じ「キャッシュ」の語で呼ばれる |
| Client Cache | **ブラウザーが持つ** RSC Payload の控え。戻る / 進むで再利用される | サーバー側のキャッシュと混同する。再読み込みで消える |

**Route Handler は React の component tree の外にある。** `fetch` の自動 memoization が効くのは component tree の中なので、`route.ts` から呼ぶ経路では同じ前提を置かない。

**1 レンダリングの trace に同じ取得が複数本見えても、memoization の失敗とは限らない。** 再試行は memoization より
内側（fetch wrapper の試行）で起きるので、`cache()` が効いていても試行の数だけ span は増える。先に応答を
見る —— 失敗した試行が並んでいれば再試行であり、成功した呼び出しが別々の呼び出し元から並んでいれば
memoization が効いていない。

### 遷移

| 語 | 意味 | 取り違え |
| --- | --- | --- |
| Client-side navigation | ページ全体を作り直さず、変わった部分だけ差し替える遷移 | `<a>` による通常の遷移とは別物。`Link` はこちら |
| Prefetching | 遷移先を先読みしておくこと | — |
| `router.refresh()` | サーバーから受け取った Server Component の結果を反映し、影響を受けない Client Component の状態を保つ | ブラウザーの再読み込みとは別物。あちらは client state を捨てる |
| `refresh()`（`next/cache`） | Server Action 側の対応物。キャッシュを何も無効化せず、現在の route を action の応答でレンダリングし直す | `revalidatePath` とは別物。あちらは path を無効化し、訪問済みのページにも取り直しの印を付ける |
| Version skew | ユーザーが開いたままの間に新しいバージョンがデプロイされ、新旧が食い違うこと | 「たまに壊れる」で片付けられがちだが、原因の名前が付いている |

### 境界とエラー

| 語 | 意味 | 取り違え |
| --- | --- | --- |
| Error Boundary | 配下で投げられた例外を捕まえて代わりの表示を出す仕組み。`error.tsx` がこれにあたる | **Client Component でなければならない。** また production では Server Component から投げられた例外の本文が伏せられ、境界には汎用の文言と `digest` しか届かない（[ADR 0046](../adr/0046-error-handling.ja.md)） |

### ルーティングの残り

| 語 | 意味 | 取り違え |
| --- | --- | --- |
| Dynamic route segment | `[id]`。値が入る階層 | — |
| Catch-all segment | `[...slug]` / `[[...slug]]`。以降の階層をまとめて受ける | — |
| Private Folder `_name` | **URL に現れない**フォルダー。ルーティングの対象から外す | **URL に出ないフォルダーは 2 種類ある。** `(name)` はレイアウトシェルを分けるため、`_name` はルーティングから外すため。目的が違う |

### ビルドと配信

| 語 | 意味 | 取り違え |
| --- | --- | --- |
| ISR（Incremental Static Regeneration） | 静的にレンダリングしたものを期限付きで作り直す | 名前が難しいだけで、やっていることは「静的だが古くなったら再レンダリングする」 |
| Static Export | ページを全部静的ファイルとして出す構成 | 採るとサーバーが無くなるため、Request-time API も Route Handler も使えなくなる |

### その他

| 語 | 意味 | 取り違え |
| --- | --- | --- |
| `params` / `searchParams` は Promise | Next 15 以降、`await` してから読む | 同期で読めた頃のコード例が大量に残っている |
| Edge runtime / Node.js runtime | 実行環境が 2 つある | [`instrumentation.ts`](../../src/instrumentation.ts) が `NEXT_RUNTIME` で分岐しているのはこのため |
| Turbopack | デフォルトのバンドラー | webpack 前提の設定情報に当たることがある |

## 表では足りない語

### Request-time API — 触るとレンダリング方式が変わる

`cookies()` / `headers()` / `searchParams` / `draftMode()` の 4 つ。これらに触れたコンポーネントは、その時点で **dynamic rendering へ倒れる**。

倒れるのはページ全体ではなく、触れたコンポーネントを含む区画である。したがってツリーの深いところにある小さなコンポーネントが `cookies()` を読んだだけで、その区画は毎リクエストレンダリングされるようになる。

**「読むだけ」という感覚と実際の影響が釣り合わない。** Cache Components を持たないモデル（静的がデフォルトで、触れた区画が黙って動的へ倒れる）では、静的に配れるはずだったところが動的になっていることに書いた側は気付きにくい。このリポジトリのモデル（[有効にしている](#このリポジトリは有効にしている)）では黙って倒れることはなく、シェルの外で触れると build が落ちる —— 触れる部分はダイナミックホール（`<Suspense>` の内側）へ置く。どちらのモデルでも、静的に保ちたい部分とリクエストごとに変わる部分は Suspense で区切って別々に扱う。

### Route Group `(name)` — URL に出ないだけではない

括弧で囲んだフォルダーは URL に現れない。`app/(marketing)/about/page.tsx` は `/about` である。ここまでは知られているが、**副作用が 2 つある**。

- **グループごとに root layout を分けられる。** 分けた場合、**異なる root layout を跨ぐ遷移はフルページリロードになる**（client-side navigation にならない）。レイアウトシェルを分けたこと自体が遷移の質を変える
- **別のグループが同じ URL へ解決するとエラーになる。** `(marketing)/about` と `(shop)/about` はどちらも `/about` なので共存できない

### Partial Prerendering (PPR) — 1 つの機能ではなくモデルの切り替え

**難しいのは機能そのものではなく、それまで前提にしていたモデルが崩れるところである。** 順に 4 つ崩れる。配信の形そのものは「[レンダリングする時点の違い](#レンダリングする時点の違い)」の図で先に見ておくと早い。

**1 つの route は静的か動的かのどちらか、という前提が消える。** PPR は 1 つの route の中に静的な部分と動的な部分を同居させる。build 時にレンダリングできる範囲を「静的なシェル」として出力し、レンダリングできない部分にはダイナミックホールを空けておく。リクエスト時にそのダイナミックホールへ動的な中身を streaming で流し込む。

**Suspense の役割が変わる。** それまで `<Suspense>` は「待っている間に代わりを出す」ための飾りだった。PPR ではそれが**静的と動的の境界線そのもの**になる。書き方は同じで意味だけが重くなり、境界を 1 つ動かすと静的に配れる範囲が変わる。

**デフォルトが反転する。** データ取得は**動的がデフォルト**になり、キャッシュしたいものに `"use cache"` を付けて選ぶ形になる。従来モデルの「静的がデフォルトで、動的にしたいものが opt-out」とは向きが逆である。

**遷移の意味論まで変わる。** client-side navigation が React の `<Activity>` を使うようになり、前の route が unmount されずに隠されるだけになる。**戻ると state が残っている。** 便利だが、「開いたまま離れた」状態が残る前提で作っていないコンポーネントは影響を受ける。

#### 3 つの語の関係

| 語 | 位置づけ |
| --- | --- |
| `"use cache"` | **指示子**。route / コンポーネント / 関数に「キャッシュしてよい」とマーカーを付ける。ファイル先頭なら全 export、関数の先頭ならその戻り値が対象 |
| Cache Components | **機構**。`"use cache"` を軸に、静的・キャッシュ済み・動的を 1 つの route の中で混ぜられるようにする。寿命は `cacheLife()`、タグ付けは `cacheTag()` |
| Partial Prerendering (PPR) | **その機構で得られるレンダリングの形**。静的なシェルを即座に返し、動的な部分は準備でき次第 streaming で流し込む |

`"use client"` / `"use server"` と字面が揃っているが、**3 つで 1 組の選択肢ではない**。前 2 つは実行場所と呼び出し可否の話で、`"use cache"` はキャッシュの話である。

#### route 単位で試せるものではない

Next 16 では `cacheComponents: true` の 1 つに束ねられ、有効にすると PPR がデフォルトの挙動になる。Next 15 にあった `experimental.ppr` と route 単位の `experimental_ppr` は**削除された**。つまり**リポジトリ全体のモデルを切り替えるスイッチ**であり、1 画面だけ試すことはできない。

#### このリポジトリは有効にしている

`next.config.ts` に `cacheComponents: true` を書いている。したがって**このモデル**で動いており、取得は `use cache` を付けたものだけがプリレンダーへ入り、それ以外はダイナミックホールとして後から届く。判断と根拠は [ADR 0020](../adr/0020-cache-components-decision.ja.md) が持つ。

有効にした結果、次の 3 つが実装の作法として効いてくる。

- **レンダリングするモードを画面が宣言しない。** segment config（`export const dynamic`）は併存しない。シェルとダイナミックホールの分かれ目は `<Suspense>` の位置そのもので、`params` / `searchParams` / cookie / 認可の判定 / 実時計はすべてダイナミックホールの内側で解く
- **シェルを配れない画面だけが名乗る。** `export const instant = false` がその宣言で、宣言と実態の突合は `scripts/render-mode` が `prerender-manifest.json` の `compute` に照らす
- **現在地を読む client コンポーネントもダイナミックホールを要る。** `usePathname` / `useSearchParams` は動的な区間を持つ route のシェルでは解決できず、読む側を `<Suspense>` で包むまで build が通らない

**外部の情報を読むときは、どちらのモデルの話かを先に確かめる。** Next.js 自身のドキュメントも Cache Components 前提のページと従来モデル向けのページが別々にある。区別を見落とすと、書いてあるとおりにしても動かない。

### Code Splitting / Tree Shaking — 代償を見積もる道具

- **Code Splitting**: **route 単位**で JavaScript を分割する。開いたページに届くのは、その route に要る分だけ
- **Tree Shaking**: 使っていない export を build 時に落とす

この 2 つがあるので、「Client Component を 1 つ足したらアプリ全部の JavaScript が届く」にはならない。**増えるのはその route の塊だけ**である。

逆に言えば、**使っているものは落ちない**。大きなライブラリを Client Component から import すれば、その route の塊はその分だけ膨らむ。レイアウトシェルを Client にせずアイランドを差す形が効くのはここで、アイランドが小さければ import も小さい。

### Parallel Routes / Intercepting Routes — 知らないと自前で組んでしまう

- **Parallel Routes**（`@folder`）: 1 つの layout の中に**複数のページを同時に**、あるいは条件によってレンダリングする。独立した区画が並ぶ画面で使う
- **Intercepting Routes**: 遷移元によって同じ URL のレンダリングのしかたを変える

組み合わせると、「一覧から押したときはその場にモーダルで開き、同じ URL を直接叩いたら全画面で開く。**URL は共有できる**」という形が、ルーティングの機能だけで成立する。

**知らないと、同じことを client state とモーダルの出し分けで自前に組むことになる。** その場合 URL が変わらないので、共有も戻る操作も成立しない。「一覧から詳細をモーダルで開きたい」と思った時点で最初に検討する選択肢である。

## ここでは扱わない語

次は Next.js 固有の語ではあるが、**判断を持っている ADR が別にある**。ここに定義を書くと二重管理になるため、誘導だけ置く。

| 語 | 判断の在り処 |
| --- | --- |
| Metadata | [ADR 0023](../adr/0023-seo-metadata-strategy.ja.md) |
| Font Optimization / Image Optimization | [ADR 0024](../adr/0024-fonts-and-images.ja.md) |
| Redirect / Rewrite | [ADR 0022](../adr/0022-middleware-policy.ja.md) |
| Not Found | [ADR 0046](../adr/0046-error-handling.ja.md) |
| Environment Variables | [ADR 0017](../adr/0017-environment-variable-management.ja.md) |
| Import Aliases | [ADR 0014](../adr/0014-directory-structure.ja.md) |

## 自分で確かめる

思い込みで判断せず、次の 2 つで足りる。

```bash
# 初期 HTML に中身が入っているか（JavaScript 実行前の状態が見える）
curl -s http://localhost:3000/<path> | grep -o '<探したい文字列>'
```

ブラウザーの console に hydration の警告が出ていないかを見る。出ていなければ、サーバーとブラウザーの出力は一致している。

**開発サーバーの状態を過信しない。** 起動時に一度だけ走る初期化（モックの起動など）は、ファイルを保存して再コンパイルした後に失われていることがある。挙動が変わったように見えたら、開発サーバーを立て直してから判断する。
