> **このファイルは [`README.md`](README.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `README.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `README.md` だけです。このファイルは人間が読むための翻訳です。

# features

画面単位の機能スライスです。各 `features/<name>/` に画面ユースケース、専用 UI、hook、Server Action をフラットに共置します。

## 受け入れるもの

- データ取得の編成、複数 API の集約、フォーム送信フロー、楽観更新
- その feature 専用の UI、hook、`actions.ts`

## 受け入れないもの

- 他 feature への直接依存
- 複数 feature で共有すべき要素、バックエンドの業務ロジック

## slice の一覧

**このレイヤーの役割論はここが持ち、各 slice の README はそれを再掲しません。** 子が書くのは、その
slice に固有の線引きと、契約・仕様・デザインへのインデックスです。テンプレートは
[feature README テンプレート](../../docs/templates/feature-readme.ja.md) が持ちます。
`pnpm gen feature <name> --screen=<画面>` は、feature が無ければ README ごと、既に在れば画面の
ディレクトリだけを足し、止まるのは `<name>/<画面>/` が既に在るときだけです。

| slice | 役割 | README |
| --- | --- | --- |
| `auth/` | 身元を預けるエントリポイント。認証そのものは持たず、BFF のエンドポイントへ渡す | [README](auth/README.ja.md) |
| `dev-session/` | 開発時に主体を差し替える面。本番のバンドルには載らない | [README](dev-session/README.ja.md) |
| `maintenance/` | 配信を止めているあいだ、全ルートの代わりに見せる面 | [README](maintenance/README.ja.md) |

<!-- sample:begin -->
同梱のサンプルが加えるもの:

| slice | 役割 | README |
| --- | --- | --- |
| `home/` | 入口の面。複数の取得を並べ、片方の失敗で全体を落とさない | [README](home/README.ja.md) |
| `products/` | 題材を探して眺める。条件を URL に載せ、増分で読み進める | [README](products/README.ja.md) |
| `cart/` | 買う前の入れ物。他 slice へ操作のエンドポイントを facade で貸す | [README](cart/README.ja.md) |
| `checkout/` | 確定の手前。カートと届け先を突き合わせ、1 回だけ送る | [README](checkout/README.ja.md) |
| `purchases/` | 確定したものの履歴と 1 件の詳細、そこからの状態遷移 | [README](purchases/README.ja.md) |
| `account/` | 自分の記録。登録・編集・退会と、自分向けの集計 | [README](account/README.ja.md) |
| `inquiry/` | サポートとのやり取り。届いた 1 通が取り直しを待たずに並ぶ | [README](inquiry/README.ja.md) |
| `coupons/` | 持っているものと、キャンペーンコードで受け取れるもの。状態は画面側で現在時刻に照らして決める | [README](coupons/README.ja.md) |
| `admin/` | 役割を持つ主体だけが入る運用面 | [README](admin/README.ja.md) |
| `site-info/` | 取得を持たない静的な面 | [README](site-info/README.ja.md) |
<!-- sample:end -->

## slice の中の語彙

ディレクトリ構成の 2 軸（画面 × 性質）と、`page-content` / `view` / `ui/` / `facade/` の意味は
[0014](../../docs/adr/0014-directory-structure.ja.md) が持つ。**ここが持つのは、その下で同じ名前が同じ
役割を負う module の一覧** —— どの slice でも綴りと持ち物を揃える語彙 —— である。名前が揃っていれば、
開かずに「何を呼べて、何で検証されるか」が決まる。コンポーネントを `ui/` に置くか `components` へ上げるかの
分岐は [`docs/design/placement.md`](../../docs/design/placement.ja.md)、手を動かす順は
[画面を 1 つ作る tutorial](../../docs/tutorial/build-a-screen.ja.md) が持つ。

| module | 持ち物 | 持たないもの |
| --- | --- | --- |
| `<screen>/page-content.tsx` | URL の解釈、条件で変わらない取得、待機の境界の配置、`not-found` の分類 | 見た目 |
| `<screen>/results.tsx` | 条件で変わる取得だけ。`page-content` が置いた `Suspense` の内側に居て、取り直す範囲を区切る | 操作面（検索欄・絞り込み・効いている条件の表示） |
| `<screen>/view.tsx` | props だけでレンダリングできる画面の合成。`page-content` が取った値を受けて組む | 取得 |
| `<screen>/breadcrumb-content.tsx` | 現在地までの階層。app レイヤーの `@breadcrumb` slot が置く。名前のために本文と同じ取得を通ってよい —— 同じレンダリングの中で 1 回に畳まれる | |
| `<screen>/ui/<part>/` | その画面のコンポーネント。1 コンポーネント 1 ディレクトリで、実装・test・stories を共置する | 他の画面からの参照（2 つ目の画面が要れば 1 段上へ） |
| `ui/skeleton/` | ローディング表示。実物と同じ段組みで、プレースホルダーの数は 1 画面に収まる固定値。`aria-hidden` で、中に `LoadingAnnouncement` を 1 つ置く | 実データの件数との一致 |
| `ui/submit-button/` | `useFormStatus` を読む送信の操作。`form` をレンダリングする component の**子**として切り出す | |
| `ui/error-state/` | 取得に失敗したときの表示。レンダリングするのは route の `error.tsx` | 文言の組み立て（分類から `errors` が引く） |
| `query.ts` | URL のキーの綴り、行き先の組み立て、いま見ている場所の型 —— **組む側** | `searchParams` を読むスキーマ |
| `read-<対象>.ts` | `searchParams` を zod で読む側。読めない値をデフォルトへ倒すか、キーを名指しして返すかはここが決める | 行き先の組み立て |
| `page-size.ts` | 1 度に並べる件数。条件の解釈から切り離す —— client が引いても検証ライブラリを連れて来ない | |
| `paths.ts` | この feature が所有するルートの綴りと組み立て。画面を挟まず直下。他 feature が指すなら `facade/paths/` へ出す | 他 feature が所有するルートのコピー |
| `actions.ts` | Server Action。編成と分類だけ | 業務ロジック、`FormData` の解き方、文言 |
| `form-names.ts` | `FormData` の項目名の宣言。送る側と読む側が同じ綴りを引く。**検証を持たない** —— 入力欄が要るのは綴りだけで、受け取る側の検証を連れて来ない | |
| `parse-<対象>-form.ts` | `FormData` を型へ解く境界。読めなければ `null`（空文字を数へ変換しない —— `Number` は欠落も空文字も `0` と読む）。受け付ける範囲は契約が拒む | |
| `form-state.ts` | `ActionState<T, Field>` をこの画面の項目名で閉じた型、app レイヤーから受け取る Action の型、この画面でしか言えない文言 | |
| `<範囲>.fixture.ts` | story と test が読む固定値。`satisfies` で表示モデルに合わせ、画像は `~catalog/lib/sample-asset` から取る。長い名前・画像の無いもの・事情の立ったものを混ぜ、器の幅と分岐が story に現れるようにする | 判定 |
| `__mocks__/actions.ts` | カタログでの Server Action の差し替え。`fn(async () => succeededActionState(...))` に `.mockName` を付ける | 本番経路からの import |
| `facade/<part>/` | 他 feature に貸す面 —— ルート、URL 契約、題材の語彙を持つ UI、他 feature から起こす Action と、その `__mocks__` | feature 内部への参照（`architecture.ts` の `features-facade` が止める） |
| `use-<対象>.ts` | 状態や購読を伴う方針。hook に切るかどうかの基準は [0008](../../docs/adr/0008-frontend-responsibility.ja.md)（feature 内でのコンポーネントの分け方） | 純粋な計算（関数で足りる） |

- **画面が 1 つの間は `<screen>/` を省いて直下へ置いてよい**（[0014](../../docs/adr/0014-directory-structure.ja.md)）。
  `pnpm gen feature` は最初から画面ディレクトリを作る —— 2 つ目の画面が来たときに 1 つ目を移す
  作業を無くすためで、2 つ目以降も同じ `--screen` で足す
- **ネストした README（`<name>/<resource>/README.md`）は `test-requirement` と `coverage-exclusions`
  だけを宣言し、`imports-allowed` / `forbidden` を持たない。** 境界は要素の根に付き、宣言できるのは
  `<name>/README.md` だけである（`scripts/architecture/readme-scan.ts` が落とす）
- **`coverage-exclusions` には `__mocks__/**` と `*.fixture.ts` を並べる。** 除外の理由と撤去条件は
  `scripts/lib/untested-modules.ts` の宣言が持ち、README が持つのは並びだけである
  （[0049](../../docs/adr/0049-testing-strategy.ja.md)）

## 取得と待機の境界

**条件で変わるものと、変わらないものを分ける。** `page-content` が取るのは条件に依らないもの
（絞り込みの候補、マスター）で、条件で変わる一覧と件数は `results` が持つ。`results` を包む
`Suspense` には**条件を直列化したキー**を与える —— 条件が変われば一覧は総入れ替えで、キーが無いと
次の一覧が届くまで前の条件の一覧が残る。分けないと、条件を 1 つ変えるたびに操作面ごとローディング表示へ
落ち、続けて絞り込む足場が消える。

```tsx
<XxxListView selection={selection}>
  <Suspense fallback={<XxxListSkeleton />} key={serialize(selection)}>
    <XxxListResults query={parsed.query} />
  </Suspense>
</XxxListView>
```

- **ダイナミックホールの内側の client island には、中身から作った `key` を渡す。** 読み進めた分は island の state
  にあり、props が変わっても入れ替わらない。中身からキーを作れば、取り直したときだけ積み直り、
  変わっていなければ読み進めた位置が保たれる
- **待機の境界は、同時に届くものにつき 1 つ。** 同じリクエストで届くものを別々の `Suspense` へ割ると、
  画面が二度継ぎ足されて読み始めた位置が動く。同じ取得を外枠と本体が読んでも、取得エンドポイントがリクエストの中で
  memo 化されていれば往復は増えない
- **本体でない取得の失敗は値へ倒し、記録だけ残す。** 件数・補助の表示のような添え物は `.catch` で
  `undefined` へ倒して `reportQuietly(() => getLogger().warn(...))` に残し、本体の失敗はそのまま投げて
  route の `error` 境界へ渡す。互いに依存しない系統をどれも本体として出すなら `Promise.allSettled`
  で受け、系統ごとの状態（`ready` / `failed`）へ写して `view` に渡す —— `Promise.all` は最初の失敗で
  待機を打ち切り、成功した系統の結果が手元にあっても使えない
- **`not-found` の分類は `page-content` が受ける。** 取得の失敗を `findAppError` で分類し、
  `NOT_FOUND` なら `notFound()`、それ以外は投げ直す。見つからない面をレンダリングするのは route の
  `not-found.tsx` で、このレイヤーは分類だけを持つ
- **待機の境界は `loading.tsx` ではなく `Suspense` で置き、置く場所は 2 つある。** route の
  `page.tsx` が `page-content` ごと包む形と、`page-content` が `results` を包む形で、後者は操作面を
  待機の外に残したいときに採る。前者では `params` / `searchParams` を promise のままダイナミックホールの内側で解く
  （レイアウトシェルの側で待つと、待っている間はシェルすら配れない）

画面の 4 状態（[docs/rules.md](../../docs/rules.ja.md#states)）の持ち主は次の表で決まり、
**このレイヤーが持つのは表示のコンポーネントだけ**である。

| 状態 | 持ち主 | このレイヤーに在るもの |
| --- | --- | --- |
| loading | `Suspense` の fallback | `ui/skeleton/` |
| empty | `view`（「まだ無い」と「絞った結果が無い」を分ける） | `ui/empty/` か `view` の分岐 |
| error | route の `error.tsx` | `ui/error-state/`。文言は境界が `errors` から引いて渡す（production では `digest` しか届かない） |
| not-found | route の `not-found.tsx` | 分類だけ（`page-content`） |
| 操作の失敗 | `ActionState` | その操作の隣に出すコンポーネント。画面の状態にはしない |

**取得を持たない画面は loading / empty / error を持たず、README に「持たない理由」を書く。** 状態が
1 つしか無いなら画面まるごとの story も置かず、見た目は E2E の画面比較が受け持つ —— 置いても
`Default` 1 本になり、VRT の実行時間だけが伸びる。

## 送信の形

`<form action>` + Server Action + `ActionState` の正機構は [0033](../../docs/adr/0033-form-mutation-ux.ja.md)、
Action の置き場は [0008](../../docs/adr/0008-frontend-responsibility.ja.md)（Server Action の置き場の規則）、
冪等キー・409・確認 dialog の規則は [docs/rules.md](../../docs/rules.ja.md#forms) が持つ。
ここが持つのは、それを slice の中でどう割るかである。

1. 入力欄は `form-names.ts` の綴りで `name` を付ける
2. Action は `parse-<対象>-form.ts` で `FormData` を解く。解けなければ `failedActionState({ formError })`
   —— 文言はその画面の定数で、「画面を読み込み直す」を促す
3. `adapters` を呼び、失敗は `actionStateFromError` で分類へ写す。**冪等キーを運ぶ要求より前の失敗は、分類を付けずに
   返す**。画面がそれを送信の結果として読むためである（[docs/design/forms.md](../../docs/design/forms.ja.md)）。**`UNAUTHENTICATED` と分類された失敗は
   返さない** —— `catch` の中でまず `isUnauthenticated(error)` なら、フォームのある画面を戻り先としてサインインへ
   redirect する（`auth/facade/` の `loginPath`。[0022](../../docs/adr/0022-middleware-policy.ja.md)）
4. 成立したら `refresh()`（キャッシュしていないデータの画面に留まる）、`revalidatePath`（別の route にも出す）、
   または `redirect`。**値が外枠（header・サイドバー）にも出るなら経路 1 つの
   無効化では外枠が古いまま残る** —— `revalidatePath("/", "layout")` を、`project-rules/no-app-wide-revalidate`
   の抑止に理由を添えて使う

- **成功値は「成功した状態が画面に現れるか」で決める。** `redirect` する送信と、同じ往復で再レンダリングされる
  Server Component が結果を出す送信は `ActionState<void>`。成立した時点で対象が一覧から消えていて
  結果の文言が対象を名指しする必要があるときだけ、成功値に呼び名を持つ
- **app レイヤーに住む Action は route が props で渡し、その型を `form-state.ts` が持つ**
  （`(state, formData) => Promise<State>`）。画面は送信先を自分で決めない —— 決めてよいのは
  `adapters/server/auth` へ触れられる app レイヤーだけである
- **冪等キーは、送るアイランドが mount のときに `components/use-submission-key.ts` を通して作る。** 応答が送信を
  確定させたら作り直し、結果が定まらないあいだは保つ（`409` を「同じキーの要求が処理中」に充てるエンドポイントは
  `conflict` としてそう宣言する）。`page-content` は作らない。props に載せたキーは router cache が持つ画面のコピーに
  残り、送信が成立した後に「戻る」で戻ると、送り終えたキーのまま画面が戻ってくる（[docs/design/forms.md](../../docs/design/forms.ja.md)）。多くの行に操作を差し出す一覧は、代わりに行ごとに 1 つ持つ。設定（PUT）と削除は 2 度届いても
  結果が変わらないのでキーを持たない
- **競合（409）だけ言い分ける。** 押した人が取れる行動（画面を読み直す）が他の失敗と違う
- **確認の中で送る操作は、送信中も失敗時も dialog を開いたままにする。** 押した時点で閉じるコンポーネント
  （`AlertDialogAction`）を使うと、送信中の表示も失敗の文言もユーザーが見ていない場所に出る

## レンダリングを span に載せる

エクスポートを `observability` の 2 つで包む。**どちらで包むかは置き場で決まる。**

| 置き場 | 使うもの | デフォルト |
| --- | --- | --- |
| 画面の最上位（`<screen>/page-content` / `<screen>/view`、およびシェルの側で取得を持つ合成） | `withScreenSpan` | 有効 |
| `<screen>/ui/**` | `withPartSpan` | 無効（`OBS_RENDER_SPANS=part` で開く） |

```tsx
export const XxxPageContent = withScreenSpan(
  "features/<name>/<screen>/page-content",
  async ({ id }: XxxPageContentProps) => {
    // 取得と組み立て
  },
);
```

**シェルとダイナミックホールに割れた画面は、最上位が 2 つ以上になる。** Cache Components 有効下では、待たずに配れるセクションを
`Suspense` の外へ出すことがある。出した側も取得を持つ画面の最上位なので `withScreenSpan` で包み、
span 名はその module のパスに揃える —— 1 つの route に最上位の span が複数立つことになるが、それは
シェルとダイナミックホールが別々に解決されるという事実そのものである。

仕組みと span の読み方は [observability/README.md](../observability/README.ja.md) が持つ。

- **名前は `src/` からのモジュールパスと一致させる。** span 名がそのまま置き場を指すので、ずれると trace からファイルへ戻れない。ユーザーの入力を混ぜない
- **client component（`"use client"` を持つファイル）は包まない。** ブラウザーでのレンダリングでは span を作らないため、包んでも得られるのは server レンダリングの 1 回分だけである
- **取得を持つ側を包むと帰属が付く。** `page-content` が待つ通信はその span の中に入るので、外向きの `fetch` を画面へ結び付けられる
- **コンポーネントは常用しない。** `part` を開けると 1 レンダリングの span がレンダリングするコンポーネントの数だけ増える。値打ちが出るのは、分岐した結果——どの姿を返したか——を trace から読みたいときである

## カタログに載せる

画面は `Page/`、コンポーネントは `Features/` に置く（先頭セグメントの決まりは
[`components/README.md`](../components/README.ja.md)）。**`<screen>/ui/**` と `facade/**` のレンダリングするコンポーネントは、
すべて自分の story を持つ。** 画面の story から届く状態であっても持つ —— 画面はコンポーネントを 1 つの姿で
しか通らないので、コンポーネントが表せる残りの状態（バンドごとの幅・契約上の最大長・送信中・拒まれた結果）は
そこに現れない。

story を持てないのは**ブラウザーでレンダリングできないコンポーネントだけ**である。`server-only` を辿る取得を中に持つ
async な合成がそれにあたる。持てない理由と、中身がどこで見られるかを本体の doc に書く。
**そこへ寄せないように分ける** —— 取得を持つ合成と見た目を持つコンポーネントを分け、状態を props で受ける側に
story を持たせる。1 つに束ねると、見え方を確かめるのに取得が要るコンポーネントが残る。

- **`title` の体系は [`components/README.md`](../components/README.ja.md) が持つ。** 所有者はそこ 1 か所
  なので、ここにはコピーしない
- **画面の story は route と同じレイアウトシェルで包む decorator を持つ。** shell・読み幅・見出しを `page.tsx` と
  同じコンポーネントで再現し、`layout: "fullscreen"`、docs は `inline: false` に `iframeHeight` を添える。
  バンドごとの姿は story ごとに `globals.viewport` で固定する。レイアウトシェルが持つ横断 UI（サイドバーなど）を画面の
  story に足すかは、実物に同じ並びがあるかで決める
- **現在地を読むコンポーネント（nav の `aria-current` など）を含む story は `parameters.nextjs.navigation.pathname` を与える**
- **`@see Storybook` は自分の story を指す。** 画面の story を指していると、そのコンポーネントを直す人が
  確かめる先を見つけられない
- 送信中は解決しない送信先（[`~catalog/lib/pending-action`](../../.storybook/lib/pending-action.ts)）で
  留める。すぐ返る送信先では、撮る前に送信が終わっている
- Server Action を直に読むコンポーネントは、`.storybook/preview.tsx` の差し替え宣言に載せる。載せないと、
  押した先で `config` の読み込みに落ちる。**失敗の見え方は story の `beforeEach` で
  `mocked(action).mockResolvedValue(failedActionState(...))` と差し替える** —— 失敗は props では
  作れない
- 入力の状態を外から受けるコンポーネントは、本物の hook を通した器で包む。差し替えると label と control の
  対応まで偽物になり、カタログで確かめられるものが無くなる
- 成立と同時に別の URL へ送る Action の代役は、**成功を返してその場に留まる**。実物では成功の状態が
  画面に現れないが、カタログには送り先が無い。実物と違って留まることを代役の doc に書く
- story ごとに違う値を要る器は、decorator ではなく args を受ける component にする。器の値が story の
  args として型のまま扱える。decorator にすると器の値はコンポーネントの args の外に居て、`parameters` で運ぶ
  ことになり型が残らない
- overlay の探し方や docs ページの分け方など、**カタログの器そのものに由来する決まりは
  [`.storybook/README.md`](../../.storybook/README.ja.md) が持つ**

## テストの取り方

手段は [0050](../../docs/adr/0050-test-verification-methods.ja.md)（async RSC は `render(await X(props))`）、
書き方は [docs/testing-conventions.md](../../docs/testing-conventions.ja.md) が持つ。このレイヤーで繰り返す形は
次の 3 つである。

- **`page-content` のテストは境界を見る。** `adapters` を `vi.hoisted` + `vi.mock` で差し替え、
  `results` は目印を返す stub に置き換えて、条件で変わるものが待機の境界の内側に置かれたことと、
  URL から契約へ写した条件（`toHaveBeenCalledWith`）を見る。取得の失敗は「握り潰さず境界へ渡す」
  ことを `rejects` で見る
- **`view` のテストは fixture を props に渡す。** 状態ごとにレンダリングし、a11y は `axe` で見る。Server Action
  の module は `vi.mock` で `vi.fn()` に差し替える
- **値を返すもの（`parse-*` / `read-*` / `query` / `paths` / hook）は `unit`。** レンダリングを持たず、戻り値と
  分岐を直接照合する

## 運用

- 横断利用が必要になった要素は責務に応じて `model`、`components`、`adapters`、`capabilities`、`stores` へ昇格する
- Server Action は編成だけを担い、業務ロジックを置かない
- feature の根（`features/<name>/README.md`）は同じ frontmatter を持つ README を置く。ネストした
  README が宣言できるものは「slice の中の語彙」の末尾にある
- **コードのコメントから ADR を参照しない。** 参照は README に集め、コメントは「置き方は同 feature の
  README」のように隣から辿れる形で書く（[`docs/rules.md`](../../docs/rules.ja.md#comments)）。
  ADR は番号もセクションも決定の所在も動くが、README はレイヤーと一緒に動くので、動いたことが参照側へ波及しない ——
  コメントが直接指していると、参照はコード側に散り、ADR からは誰が指しているか見えないまま腐る
- **宣言は `test-requirement: [feature, component, unit]` の並びで、slice が 3 つの形を抱えることを書く。**
  `feature` が掛かるのは画面の単位で組み上げたもの（`page-content` / `view` /
  `results` / シェルの側の合成）で、コンポーネントが揃って初めて成立する振る舞いを負う。**`ui/<part>/` の単一コンポーネントは
  `component` の形**——そのコンポーネント 1 つのレンダリング契約と a11y——で、**値を返す対象**（純関数、hook、Server
  Action の補助）は `unit` の形で確かめる。判別は手段ではなく合成の度合いで決める
  （[0049](../../docs/adr/0049-testing-strategy.ja.md) レイヤー別責務）。`feature` の 1 語だけを宣言すると
  feature の下の全ファイルへ一律に掛かり、React のツリーを要さない対象にまで合成の観点を課すことに
  なって、テストの側が正しいのに宣言と食い違う

## 監査の観点

| 観点 | 判定の形 | 根拠 |
| --- | --- | --- |
| `forbidden: features` — 他の feature の内側を import しない。通るのは相手の `facade/` と、画面まるごとの story だけ | violation | [0008](../../docs/adr/0008-frontend-responsibility.ja.md)（`features ↔ features` の import の禁止と、代わりの昇格の仕方）。機械: ESLint boundaries（`architecture.ts` の `features-facade` / `feature-story`） |
| `facade/` に置いたものは、どのカーネルも受け取れないもの（特定ドメインの語彙を持つ UI、所有するルートの識別子と組み立て）で、2 つ目の feature が実際に使っている | カーネルへ昇格できる形のもの、使う feature が 1 つしか無いものは suggestion | [0008](../../docs/adr/0008-frontend-responsibility.ja.md)（昇格できないものとしての feature の `facade/`） |
| 他の feature が所有するルートのパスや URL を書き写さず、所有者の `facade/` から取る | 相手の `facade/` が出している綴りと同じ文字列を書いていれば violation | [0008](../../docs/adr/0008-frontend-responsibility.ja.md)（昇格できないもの）/ [docs/rules.md](../../docs/rules.ja.md#url) |
| 複数の feature が同じ表示ロジック・UI・hook を別々に持たない。2 つ目が現れた時点で責務に応じたカーネルへ上げる | suggestion（同じ理由で変わるかは人が裁く） | [0008](../../docs/adr/0008-frontend-responsibility.ja.md)（feature 内でのコンポーネントの分け方）/ この README「運用」 |
| バックエンドの業務ロジックを持たない。契約が返さない値を計算して出さない | violation。表示のための整形か業務の判定かが読み分けられないときは suggestion | [0008](../../docs/adr/0008-frontend-responsibility.ja.md)（カーネルの受入基準 4） / [0036](../../docs/adr/0036-backend-role-separation.ja.md) 禁止事項 |
| feature の `actions.ts` は編成だけを持ち、主体の断言が要らないものに限る。断言が要る変更は `src/app/**/actions.ts` に住む | 業務ロジックを持っていれば violation。主体に紐づく変更を断言なしで送っていれば suggestion | [0008](../../docs/adr/0008-frontend-responsibility.ja.md)（Server Action の置き場の規則）/ この README「運用」 |
| 画面の最上位（`page-content` / `view`、シェルの側で取得を持つ合成）は `withScreenSpan`、`<screen>/ui/**` は `withPartSpan` で包む。span 名は `src/` からのモジュールパスと一致させ、ユーザーの入力を混ぜない。`"use client"` を持つファイルは包まない | 最上位が包まれていない、名前がパスと一致しない、client component を包んでいる、はいずれも violation | この README「レンダリングを span に載せる」/ [docs/rules.md](../../docs/rules.ja.md#layers) |
| `<screen>/ui/**` と `facade/**` のレンダリングするコンポーネントは自分の story を持つ。持てないのはブラウザーでレンダリングできないコンポーネントだけで、その理由と中身の見られる場所を本体の doc に書く | story が無く、doc にも理由が無ければ violation。取得を持つ合成と見た目を持つコンポーネントが 1 つに束ねられていれば suggestion | この README「カタログに載せる」/ [0029](../../docs/adr/0029-ui-catalog-storybook.ja.md) |

## 関連する ADR

**このレイヤーが依存する ADR はここに集める。** 各 slice が自分の分を持つので、ここに挙げるのはレイヤーそのもの
——受入基準・import 境界・共通の据え付け——が依存しているものだけである。slice 固有のものは
`features/<name>/README.md` の同名のセクションが持つ（テンプレートは
[feature README テンプレート](../../docs/templates/feature-readme.ja.md)）。

- [0008](../../docs/adr/0008-frontend-responsibility.ja.md) — レイヤーの責務と import 境界。feature 間の直接依存を禁じ、貸すものは `facade/` に出す。Server Action の置き場
- [0014](../../docs/adr/0014-directory-structure.ja.md) — `src/` の物理配置と co-location。画面ユースケース・専用 UI・hook・Action を `features/<name>/` へ共置する
- [0016](../../docs/adr/0016-type-design-discipline.ja.md) — 判別可能 union と境界での parse。`FormData` と `searchParams` を型へ解く境界の置き方
- [0020](../../docs/adr/0020-cache-components-decision.ja.md) — Cache Components（PPR）の可否。1 つの route に最上位の span が複数立つ根拠
- [0029](../../docs/adr/0029-ui-catalog-storybook.ja.md) — カタログの方針。story を持つ範囲と、Server Action の差し替え宣言
- [0033](../../docs/adr/0033-form-mutation-ux.ja.md) — `<form action>` + Server Action の正機構と `ActionState<T>`。`form-state.ts` が閉じる器
- [0046](../../docs/adr/0046-error-handling.ja.md) — エラーの扱い。本体の失敗を境界へ渡し、添え物の失敗を値へ倒す線
- [0049](../../docs/adr/0049-testing-strategy.ja.md) — レイヤー別のテスト責務。`test-requirement` の各レイヤーが指す先と、fixture / `coverage-exclusions` の置き方
- [0050](../../docs/adr/0050-test-verification-methods.ja.md) — 検証の方法。async RSC を `render(await X())` でレンダリングする根拠
