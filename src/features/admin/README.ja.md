> **このファイルは [`README.md`](README.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `README.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `README.md` だけです。このファイルは人間が読むための翻訳です。

# admin

商品・ユーザー・キャンペーンを管理する側の画面スライスです。

ユーザー向けのスライスと同じ対象を扱っても、**コンポーネントは共有しません**。買う側は 1 件を眺めて選び、
管理側は同じ属性を件どうしで見比べます。見せ方の要求が違うものを 1 つのコンポーネントにまとめると、
どちらかの都合がもう一方へ漏れます。

## 受け入れるもの

- 管理操作のための取得の編成（一覧の位置と検索語の解釈、ページ送りの URL の組み立て）
- この画面専用の表示（商品の表・検索欄・ローディング表示）

## 受け入れないもの

- 他 feature への直接依存
- 汎用に使える表示（`StaticDataTable` / `Badge` / `CursorPagination` などは `components` から取る）
- 認可の判定そのもの（役割の宣言は `model/authz`、確定認可は route の layout が持つ）

## Route と契約

**認証はすべて「役割: admin」**です。二段で守る仕組みは「認可」に書いてあります。外枠の約束は
[`admin` の layout](../../../docs/spec/route/admin/layout.function.ja.md) が持ちます。

| Route | 仕様書 |
| --- | --- |
| `/admin` | [`screen`](../../../docs/spec/route/admin/page.screen.ja.md) / [`function`](../../../docs/spec/route/admin/page.function.ja.md) |
| `/admin/analytics` | [`screen`](../../../docs/spec/route/admin/analytics/page.screen.ja.md) / [`function`](../../../docs/spec/route/admin/analytics/page.function.ja.md) |
| `/admin/products` | [`screen`](../../../docs/spec/route/admin/products/page.screen.ja.md) / [`function`](../../../docs/spec/route/admin/products/page.function.ja.md) |
| `/admin/products/new` | [`screen`](../../../docs/spec/route/admin/products/new/page.screen.ja.md) / [`function`](../../../docs/spec/route/admin/products/new/page.function.ja.md) |
| `/admin/products/[id]/edit` | [`screen`](<../../../docs/spec/route/admin/products/[id]/edit/page.screen.ja.md>) / [`function`](<../../../docs/spec/route/admin/products/[id]/edit/page.function.ja.md>) |
| `/admin/products/[id]/stock` | [`screen`](<../../../docs/spec/route/admin/products/[id]/stock/page.screen.ja.md>) / [`function`](<../../../docs/spec/route/admin/products/[id]/stock/page.function.ja.md>) |
| `/admin/products/[id]/discontinue` | [`screen`](<../../../docs/spec/route/admin/products/[id]/discontinue/page.screen.ja.md>) / [`function`](<../../../docs/spec/route/admin/products/[id]/discontinue/page.function.ja.md>) |
| `/admin/inquiries` | [`screen`](../../../docs/spec/route/admin/inquiries/page.screen.ja.md) / [`function`](../../../docs/spec/route/admin/inquiries/page.function.ja.md) |
| `/admin/inquiries/[inquiryId]` | [`screen`](<../../../docs/spec/route/admin/inquiries/[inquiryId]/page.screen.ja.md>) / [`function`](<../../../docs/spec/route/admin/inquiries/[inquiryId]/page.function.ja.md>) |
| `/admin/shipments` | [`screen`](../../../docs/spec/route/admin/shipments/page.screen.ja.md) / [`function`](../../../docs/spec/route/admin/shipments/page.function.ja.md) |
| `/admin/users` | [`screen`](../../../docs/spec/route/admin/users/page.screen.ja.md) / [`function`](../../../docs/spec/route/admin/users/page.function.ja.md) |
| `/admin/users/[id]/coupons/new` | [`screen`](<../../../docs/spec/route/admin/users/[id]/coupons/new/page.screen.ja.md>) / [`function`](<../../../docs/spec/route/admin/users/[id]/coupons/new/page.function.ja.md>) |
| `/admin/coupons/bulk-issue` | [`screen`](../../../docs/spec/route/admin/coupons/bulk-issue/page.screen.ja.md) / [`function`](../../../docs/spec/route/admin/coupons/bulk-issue/page.function.ja.md) |
| `/admin/campaigns` | [`screen`](../../../docs/spec/route/admin/campaigns/page.screen.ja.md) / [`function`](../../../docs/spec/route/admin/campaigns/page.function.ja.md) |
| `/admin/campaigns/new` | [`screen`](../../../docs/spec/route/admin/campaigns/new/page.screen.ja.md) / [`function`](../../../docs/spec/route/admin/campaigns/new/page.function.ja.md) |

**`/admin/shipments` の契約・状態・Action は [shipments/README.md](shipments/README.ja.md) が、
`/admin/inquiries` の分は [inquiries/README.md](inquiries/README.ja.md) が持ちます。**
route の地図はここが持ちますが、その画面の中身は自分の README を持つ側の担当です。以下の表に
発送と問い合わせの行が無いのはそのためです。

この slice の画面が通す operationId。**変更する側はこの feature が呼びません** —— Server Action が
app レイヤーにあるためで、理由は「Action 戻り値契約」に書いてあります。

| operationId | 用途 | 呼ぶ側 |
| --- | --- | --- |
| `GetDashboardSummary` | 入口と集計の数値 | feature |
| `GetProductsRankingQuantity` | 売れ筋の表 | feature |
| `GetProducts` | 商品の一覧。廃番での絞り込みを含む。クーポンの範囲が探す商品の候補 | feature |
| `GetProductsDetail` | 編集・在庫補充・廃番が読む 1 件 | feature |
| `GetProductsDiscontinueImpact` | 廃番にする前に出す見積もり | feature |
| `GetPurchases` | 商品を廃番にできなくしている進行中の購入 | feature |
| `GetProductCategories` / `GetProductStatuses` | 絞り込みとフォームの候補 | feature |
| `GetUsers` | ユーザーの一覧 | feature |
| `GetUsersDetail` | クーポンを発行する相手。発行の画面とその階層が読む | feature |
| `GetCampaigns` | キャンペーンの一覧 | feature |
| `PostProductsImages` | 画像の送信 | app レイヤーの Action |
| `PostProducts` / `PatchProductsDetail` | 商品の作成・編集 | app レイヤーの Action |
| `PatchProductsStock` | 在庫の増減 | app レイヤーの Action |
| `PostProductsDiscontinue` | 商品の廃番と、代替クーポンの発行 | app レイヤーの Action |
| `DeleteUsersDetail` | ユーザーの退会 | app レイヤーの Action |
| `PostCoupons` | 1 人のユーザーへのクーポン 1 枚の発行。`404` のときは Action が `GetUsersDetail` で受け取り手を読み直し、受け取り手と範囲の対象を見分ける | app レイヤーの Action |
| `PostCouponsBulkIssue` | 退会していない全利用者へ 1 枚ずつ発行する。Action は人数上限と範囲対象の喪失を画面へ写す | app レイヤーの Action |
| `PostCampaigns` | キャンペーンの定義 | app レイヤーの Action |
| `PostCampaignsSuspend` | キャンペーンの配布の停止 | app レイヤーの Action |

## 状態とデザイン参照

| 画面 | 状態 | story |
| --- | --- | --- |
| 入口 | success | `Page/Admin/Dashboard/Default` |
| | empty（購入が無い） | `Page/Admin/Dashboard/NoPurchases` |
| | loading | `Features/Admin/Skeleton/{Default,Mobile}` |
| 集計 | 期間を選んだ | `Page/Admin/Analytics/RangeSelected` |
| | 両端が逆 | `Page/Admin/Analytics/RangeReversed` |
| | 期間が読めない | `Page/Admin/Analytics/InvalidPeriod` |
| | 売れ筋が空 | `Page/Admin/Analytics/NoRanking` |
| | loading（下だけ取り直している間） | `Page/Admin/Analytics/SummaryPending` |
| 商品一覧 | success（廃番の行を含む） | `Page/Admin/Products/List/Default` |
| | empty | `Page/Admin/Products/List/Empty` |
| | 絞り込み・検索・ページ送り | `Page/Admin/Products/List/{MultipleFiltered,DiscontinuedOnly,Searched,MiddlePage,LastPage}` |
| | loading | `Features/Admin/Products/List/Skeleton/Default` |
| 商品作成 | 入力・確認・拒否 | `Page/Admin/Products/Create/{Default,Confirm,Rejected}` |
| | loading | `Features/Admin/Products/New/Skeleton/Default` |
| 商品編集 | 拒否 / バージョンの食い違い | `Page/Admin/Products/Edit/{Rejected,Conflicted}` |
| | loading | `Features/Admin/Products/Edit/Skeleton/Default` |
| 在庫補充 | 補充 / 引き落とし / 在庫切れ | `Page/Admin/Products/Stock/{Replenishing,Deducting,OutOfStock}` |
| | 量が読めない / バージョンの食い違い / 取り直せない | `Page/Admin/Products/Stock/{RejectedQuantity,Conflicted,Unavailable}` |
| | loading | `Features/Admin/Products/Stock/Skeleton/Default` |
| 廃番 | success（廃番にできる）/ empty（どのカートにも無い） | `Page/Admin/Products/Discontinue/{Default,NoImpact}` |
| | 進行中の購入が残っている / 全件は並んでいない / 読めなかった | `Page/Admin/Products/Discontinue/{InProgressRemaining,InProgressPartial,RemainingUnavailable}` |
| | 確認・送信中・条件が読めない・条件が拒まれた | `Page/Admin/Products/Discontinue/{Confirming,Submitting,InvalidCondition,RejectedCondition}` |
| | 送信時に進行中の購入が見つかった（競合）/ その他の失敗 / 結果が定まらないあいだ条件を保つ | `Page/Admin/Products/Discontinue/{Conflicted,Unavailable,UnavailableLocked}` |
| | 結果の表示 / 既に廃番 | `Page/Admin/Products/Discontinue/{Discontinued,AlreadyDiscontinued}` |
| | loading | `Features/Admin/Products/Discontinue/Skeleton/Default` |
| ユーザー | success / empty | `Page/Admin/Users/List/{Default,Empty}` |
| | 退会の確認・成立・競合 | `Page/Admin/Users/List/{WithdrawConfirm,Withdrawn,WithdrawConflicted}` |
| | loading | `Features/Admin/Users/List/Skeleton/Default` |
| ユーザーへのクーポンの発行 | 入力、入力済み、バンドごと | `Page/Admin/Users/CouponNew/{Default,DefaultTablet,DefaultMobile,Filled}` |
| | 欄の誤り、有効期限より後の利用開始 | `Page/Admin/Users/CouponNew/{InvalidFields,UsableAfterExpiry}` |
| | 確認、送信中、発行済み（画面に留まる） | `Page/Admin/Users/CouponNew/{Confirming,ConfirmingMobile,Submitting,Issued}` |
| | 読み込み時に既に退会済みの受け取り手 / 送信時に失われた受け取り手 / 送信時に失われた範囲の対象 | `Page/Admin/Users/CouponNew/{RecipientWithdrawn,RecipientLost,ScopeTargetLost}` |
| | 名指された欄、その他の拒否、結果が定まらない（入力を止める）、同じキーのリクエストがまだ処理中 | `Page/Admin/Users/CouponNew/{RejectedFields,Rejected,Unavailable,ResendConflicted}` |
| | loading | `Features/Admin/Users/CouponNew/Skeleton/Default` |
| キャンペーン | success（すべての状態、配り切った行）/ empty | `Page/Admin/Campaigns/List/{Default,Empty}` |
| | ページ送り・長いコード | `Page/Admin/Campaigns/List/{MiddlePage,LastPage,SinglePage,LongCode}` |
| | 停止の確認・送信中 | `Page/Admin/Campaigns/List/SuspendConfirm`, `Features/Admin/Campaigns/List/SuspendDialog/Submitting` |
| | 停止の成立・停止済み（競合）・その他の失敗 | `Page/Admin/Campaigns/List/{Suspended,SuspendConflicted,SuspendFailed}` |
| | loading | `Page/Admin/Campaigns/List/Loading`, `Features/Admin/Campaigns/List/Skeleton/Default` |
| キャンペーンの作成 | 入力、入力済み、帯ごと | `Page/Admin/Campaigns/New/{Default,DefaultTablet,DefaultMobile,Filled}` |
| | 欄の誤り、期間や上限の逆転 | `Page/Admin/Campaigns/New/{InvalidFields,PeriodReversed}` |
| | 確認、送信中 | `Page/Admin/Campaigns/New/{Confirming,ConfirmingMobile,Submitting}` |
| | 使用済みのコード（競合）、名指された欄、その他の拒否、結果が定まらない（入力を止める）、再送への競合 | `Page/Admin/Campaigns/New/{CodeConflicted,RejectedFields,Rejected,Unavailable,ResendConflicted}` |
| | loading | `Features/Admin/Campaigns/New/Skeleton/Default` |
| 配下の全画面 | error | `Features/Admin/ErrorState/{Default,WithDigest}` |

**loading と error は画面の合成からは届きません。**ローディング表示は `Suspense` の fallback、失敗表示は
`/admin` の error 境界がレンダリングするもので、どちらも取得が成立した後の画面を撮る E2E の画面比較には
現れません。VRT へ載せる経路は story しか無いため、コンポーネントそのものを story にしてあります。

上の表は画面の状態と story の対応です。コンポーネントそのものが表せる状態（バンドごとの幅・契約上の最大長・
送信中・拒まれた結果）は各コンポーネントの story（`Features/Admin/**`）が持ちます。

## 構成

画面ごとにディレクトリを作り、その中を性質で分けます。

**商品は 5 つの画面（一覧・作成・編集・在庫補充・廃番）を持つため、画面の軸で割ってあります。**複数の画面が
共有するものは、どの画面のものでもないので 1 段上（`products/` 直下と `products/ui/`）が所有します。
ユーザーは画面の軸で掘ってあり（`users/list/` と `users/coupon-new/`）、ユーザーの画面が共有する表示名は `users/` の直下に置きます。
キャンペーンは一覧と作成が別の画面なので、画面の軸で掘ってあります（`campaigns/list/` と `campaigns/new/`）。
ユーザーの一覧とキャンペーンの一覧はどちらもオフセットでページを送り、どちらも行の操作を送る前に確認を挟むため、
両者が共有するもの —— ページ番号の選び方、ページ送りそのもの、確認の開閉の方針 —— はどちらの画面の下でもなく
feature の直下に置きます。同じく、商品とキャンペーンのフォームが共有する入力欄・マスターの候補・結果の鮮度と、
廃番とキャンペーン作成の 2 画面が共有するクーポンの値引きの読み方も、feature の直下に置きます。クーポンの範囲の読み方、
値引きと範囲の入力欄、範囲が探す商品の候補、壁時計の日時を瞬間へ確定させること、そうしたフォームの入力値と触れたマーカー、
確認した送信の失敗をどこに出すかも同じで、クーポンを定義または発行するすべての画面が問うものです。

| ファイル | 役割 |
| --- | --- |
| `paths.ts` | 管理画面のパス。画面どうしの導線と、ユーザー向けのレイアウトシェルからのエントリポイントが引く |
| `analytics/period.ts` | 集計の URL 契約（期間の区分と両端の日付）とキーの呼び名。指定が成立しているかの判断も持つ |
| `analytics/read-period.ts` | URL を読む側。組む側と分けてある（[`rules.md`](../../../docs/rules.ja.md#url)） |
| `analytics/period-window.ts` | 選ばれた期間が対象にしている暦日。契約が返さないので同じ規則を辿る |
| `summary-cards.ts` | 合成済みの集計を数値カードの並びへ写す。母集団の断りを値に添える |
| `analytics/ranking-rows.ts` | 売れ筋の表に並べる 1 行。順位は契約が返した並びの位置 |
| `dashboard/page-content.tsx` | 入口（今日）の取得と組み立て |
| `analytics/page-content.tsx` | 集計の URL 解釈と、取り直す範囲の区切り。取得は持たない |
| `analytics/summary-section.tsx` | 期間が変わったときに取り直す区画。期間が決まっていないときの案内も持つ |
| `analytics/ranking-section.tsx` | 期間の選択に従わない区画。別の待機に置く |
| `dashboard/view.tsx` | 入口の画面。数値カードと内訳、期間指定への導線 |
| `analytics/view.tsx` | 集計の画面。期間の選択の下へ、取り直す区画を slot で受ける |
| `ui/stat-cards/` | 数値カードの並び。注記を値と同じ枠に置く |
| `ui/status-bars/` | 横棒のレンダリングそのもの。作図の一式を持ち込まず、要素と CSS だけでレンダリングする |
| `ui/status-breakdown/` | 横棒と数値表の併置。合計は出さない |
| `analytics/ui/period-switch/` | 集計対象期間の選び直し。日付の要らない 2 つは link |
| `analytics/ui/period-caption/` | いま出ている数がどの暦日の話かを添える |
| `analytics/ui/range-dialog/` | 期間の両端を overlay で選ぶ。中身は native の GET フォーム |
| `analytics/ui/ranking-table/` | 売れ筋の表。期間の選択には従わず、商品名は商品の面へ出る |
| `ui/skeleton/` | 集計のローディング表示 |
| `products/field-limits.ts` | 契約が課す上限と、受け付ける画像の形式 |
| `products/product-rules.ts` | 入力 1 項目の判定と文言。送る側と受ける側の両方が通る |
| `products/form-state.ts` | 商品のフォームの結果の型と、送信先の型。バージョンの食い違いの文言もここが持つ |
| `products/parse-product-form.ts` | 送られてきた内容の読み取り。入力欄の名前もここだけが持つ |
| `products/form-sections.ts` | フォームが持つ段とその並び。確認は作る画面にしかないので含めない |
| `products/use-product-values.ts` | 入力の値・触れた印・段ごとの妥当性 |
| `products/use-product-images.ts` | 選んだ画像の一覧と、送信・並び替え |
| `products/use-image-rejection.ts` | 送る前に弾かれたファイルの文言 |
| `products/use-product-form.ts` | 作成と編集が共有する状態の組み立て。送信の結果の鮮度も持つ |
| `products/form-names.ts` | 入力欄の `name`。送る側と読む側が同じ綴りを見る |
| `products/validation-summary.ts` | 項目ごとの誤りを、要約が並べる形へ写す |
| `products/image-rejection.ts` | 弾かれたファイルの言い方と、大きさの整形 |
| `products/ui/basics-section/` `description-section/` `images-section/` `publish-section/` `confirm-section/` | 作成と編集が共有する段の中身。自分が段であることは知らない |
| ↳ `description-editor.tsx` / `confirm-details.tsx` | 重いコンポーネントを**いつ読むか**と、**何をレンダリングするか**の分かれ目。器へ読み込みの都合を混ぜないため分けてある |
| `products/ui/submit-button/` `products/ui/form-feedback/` | 送信の操作と、送信の結果 |
| `products/list/query.ts` | 一覧の URL 契約（絞り込みとページ送りの位置）とキーの呼び名、廃番の選択肢の呼び名。通ってきた道もここが持つ |
| `products/list/read-location.ts` | 一覧の URL を条件へ読み戻す。読むのは画面を組み立てる地点だけで、組むのは client のコンポーネントなので、組む側と分けてある |
| `products/list/page-size.ts` | 1 ページに並べる件数 |
| `products/list/filter-option.ts` | 絞り込みで選べる候補の形と、マスターからのコピー |
| `products/list/active-filters.ts` | いま効いている条件を、解除先付きの一覧へ写す |
| `products/list/row.ts` | 表に並べる 1 行の形。商品とマスターを突き合わせて状態の見た目を決め、廃番はラベルより先に出す。廃番かどうかを持ち、廃番にする操作を当てはまる行にだけ出す |
| `products/list/status-tone.ts` | 状態のコードと見た目の対応。契約が返さない意味づけをこの画面が持つ |
| `products/list/page-content.tsx` | URL の解釈と画面の組み立て。取り直す範囲をここで区切る |
| `products/list/results.tsx` | 1 ページ分の取得と、表・ページ送りの組み立て |
| `products/list/view.tsx` | 検索欄・絞り込み・効いている条件・作成への導線。一覧本体は受け取る |
| `products/list/ui/table/` | 商品の表。行ごとの操作は menu へ畳む |
| `products/list/ui/keyword-field/` | 商品名・説明で探す入力欄。打鍵では検索せず、確定の操作で飛ばす |
| `products/list/ui/filter-control/` | 分類・状態の選択欄そのもの。選ばれた値をどう扱うかは持たない |
| `products/list/ui/filter-select/` | 選んだ時点で反映する絞り込み。広い段で使う |
| `products/list/ui/filter-sheet/` | 狭い段の絞り込み。下端の操作から開き、overlay の中でまとめて確定する |
| `products/list/ui/discontinued-control/` | 廃番の選択欄そのもの。排他の 2 つで、どちらも選ばないのが絞り込まない状態 |
| `products/list/ui/discontinued-select/` | 選んだ時点で反映する廃番の絞り込み。広い段で使う |
| `products/list/ui/skeleton/` | 表のローディング表示 |
| `products/new/page-content.tsx` `products/new/view.tsx` | 作成。段階に分けて進み、最後に確認を置く |
| `products/new/ui/skeleton/` | フォームのローディング表示。段階の進捗を先頭に持つ |
| `products/edit/page-content.tsx` `products/edit/view.tsx` | 編集。観点を切り替えて直す。バージョンを持ち回る |
| `products/edit/ui/skeleton/` | フォームのローディング表示。観点の切り替えを先頭に持つ |
| `products/stock/stock-direction.ts` | 在庫を動かす向きと、契約が受け取る符号付きの増減量への畳み方 |
| `products/stock/stock-quantity.ts` | 動かせる量として読めるかの規則。送信を読む側と見込みを出す側が同じものを見る |
| `products/stock/form-state.ts` | 在庫のフォームの結果の型と、送信先の型 |
| `products/stock/form-names.ts` | 在庫のフォームの `name`。送る側と読む側が同じ綴りを見る |
| `products/stock/parse-stock-form.ts` | 送られてきた向きと量の読み取り |
| `products/stock/page-content.tsx` `products/stock/view.tsx` | 在庫補充。フォームの器は結果だけを見る |
| `products/stock/breadcrumb-content.tsx` | 在庫補充の現在地までの階層。商品名のために取得する |
| `products/stock/ui/current-stock/` | いま判っている在庫と、その鮮度・取り直す導線 |
| `products/stock/ui/amount-fields/` | 向きと量。打っている途中の値を持ち、見込みを添える |
| `products/stock/ui/projection/` | 送信後の見込み。参考値であることと、負のときの断り |
| `products/stock/ui/skeleton/` | フォームのローディング表示 |
| `products/discontinue/coupon-rules.ts` | クーポンの有効日数の読み方と文言。値引き率は `coupon-discount.ts` が読み、この画面は自分だけが問うものを持つ。送る側と受ける側の両方が通る |
| `products/discontinue/form-state.ts` `products/discontinue/form-names.ts` | 廃番の結果の型・送信先の型・この画面でしか言えない文言と、送信の `name` |
| `products/discontinue/parse-discontinue-form.ts` | 送られてきた対象・冪等キー・確認の合図・条件の読み取り |
| `products/discontinue/discontinue-rejection.ts` | 接続先が拒否で名指しした項目を、この画面の入力欄へ写す |
| `products/discontinue/page-content.tsx` | 商品と、既に廃番でなければ見積もりの取得 |
| `products/discontinue/remaining-purchases-section.tsx` | 進行中の購入の取得。見積もりとは別の待機・別の失敗単位 |
| `products/discontinue/view.tsx` | 唯一の client アイランド。送信の状態・キー・打っている条件を持ち、3 つの立ち位置の出し分けを内側で行うため取り直しで unmount されない |
| `products/discontinue/discontinue-feedback.ts` | どの条件が確認を開かせないか、どの結果が確認を閉じるか、失敗の文言を確認の中と欄の隣のどちらに出すか |
| `products/discontinue/breadcrumb-content.tsx` | 廃番の画面の現在地までの階層。商品名のために取得する |
| `products/discontinue/ui/impact-summary/` | 見積もり、数ごとの母集団、その鮮度と取り直す導線 |
| `products/discontinue/ui/remaining-purchases/` | 商品を廃番にできなくしている購入。全件でないときと読めなかったときはそう書く |
| `products/discontinue/ui/conditions-fields/` | クーポンの条件。値は呼び出し元が持つ |
| `products/discontinue/ui/confirm-dialog/` | 確認。不可逆であることと、カートに何が起きるかを書く。`formAction` だけを受ける |
| `products/discontinue/ui/result/` | 実行が報告したこと。確認が閉じても残る場所 |
| `products/discontinue/ui/discontinued-state/` | 既に廃番の商品であることと、その日時 |
| `products/discontinue/ui/skeleton/` | 画面のローディング表示 |
| `master-option.ts` | マスターをフォームで選べる候補へ直す。送る値は識別子 |
| `use-action-result-freshness.ts` | 直前の送信の結果を、いま出してよいか |
| `ui/text-field/` `ui/select-field/` | 入力 1 項目。値は呼び出し元が持つ |
| `coupon-discount.ts` | クーポンの値引きと最低購入額の読み方と文言。百分率を契約の decimal 文字列へ、ドルをセントへ、数を経ずに写す。送る側と受ける側の両方が通る |
| `coupon-scope.ts` | クーポンの範囲の読み方と文言。種別とその対象 1 つ |
| `coupon-summary.ts` | 確認が送る値引きと範囲の欄と、その中で値引き・範囲・壁時計の値をどう読み上げるか |
| `use-product-candidates.ts` | 範囲が名前で探す商品の候補。打つのに合わせてブラウザから取る |
| `wall-clock.ts` | `datetime-local` の壁時計の値を、打った人の時間帯での瞬間へ確定させ、その瞬間を読み戻す。ブラウザで呼ぶ。読めない値は打たれたまま残し、空の任意欄として通らず読む側が退けるようにする |
| `use-coupon-form-values.ts` | 値引きと範囲を共有の入力欄から受けるフォームの、入力値、触れたマーカー、欄ごとの誤り。空の値と判断は画面が渡す |
| `open-outcome.ts` | 結果が定まらない失敗の見出し。結果が判るまで送信を保つ画面が共有する |
| `confirmation-feedback.ts` | 確認した送信の失敗の文言それぞれを、確認の中と欄の隣のどちらに出すか。どの結果で確認を閉じるかは画面が決める |
| `ui/coupon-discount-fields/` | 値引きの種類・額・上限。額の欄は種類を選んでから、上限は定率のときだけ出す |
| `ui/coupon-scope-fields/` | 範囲の種類とその対象 —— カテゴリの選択か、商品の検索 |
| `ui/radio-field/` | 少数の中から 1 つを選ぶ欄。値は呼び出し元が持つ |
| `page-window.ts` | オフセットのページ送りに並べる番号の選び方と、それぞれへの行き先の添え方。離れた範囲を省略のマーカーへ畳む。行き先の組み方は画面が渡す |
| `use-confirmation-target.ts` | どの行を確認しているかと、その行の結果が返ったら確認を閉じること。確認ごとに何を持つかは呼び出し側が決め、結果がどの行に答えたものかも呼び出し側が言える |
| `use-row-action-state.ts` | 行に対する操作を送り、その結果を、送った form から読んだ答えの行とともに持つ。送信中も確認を閉じられるため、結果がいま開いている行のものとは限らない |
| `ui/offset-pagination/` | 任意のページへ飛べるページ送り。リンクとアクセシブルな名前をデータで受け取るため、client 境界のどちら側でもレンダリングできる |
| `users/display-name.ts` | 姓と名を表示名へ並べる。順序は契約が決めない、表示側の判断である |
| `users/list/query.ts` | ユーザー一覧の URL 契約（範囲とページ番号）とキーの呼び名。上限は呼び出し側から受け取る |
| `users/list/read-location.ts` | 一覧の URL を位置へ読み戻す。上限は呼び出し側から受け取る |
| `users/list/page-size.ts` | 1 ページに並べる件数 |
| `users/list/page-content.tsx` | URL の解釈と画面の組み立て。取り直す範囲をここで区切る |
| `users/list/row.ts` | 表に並べる 1 行の形。表示名は `display-name.ts` から取り、退会済みかを真偽値へ落とす |
| `users/list/form-state.ts` `users/list/form-names.ts` | 退会の結果の型・送信先の型と、送信の `name` |
| `users/list/results.tsx` | 1 ページ分の取得と、一覧・ページ送りの組み立て |
| `users/list/view.tsx` | 絞り込み。一覧本体は受け取る |
| `users/list/ui/withdrawable-list/` | 行・確認・結果を繋ぐレイヤー。どれが同じ相手の話かをここだけが知る |
| `users/list/ui/table/` | ユーザーの表。退会済みの行には操作を出さない |
| `users/list/ui/scope-select/` | 対象の範囲の選び直し。選んだ時点で移る |
| `users/list/ui/withdraw-dialog/` | 退会の確認。不可逆であることと、後始末が同時に終わらないことを書く |
| `users/list/ui/withdraw-feedback/` | 退会の結果。確認が閉じても残る場所 |
| `users/list/ui/submit-button/` | 退会の送信。`useFormStatus` を読むため form の子で切り出す |
| `users/list/ui/skeleton/` | 表のローディング表示 |
| `users/coupon-new/issue-rules.ts` | 有効期限・利用開始・最低購入額の読み方と文言、その前後関係。値引きと範囲は `coupon-discount.ts` / `coupon-scope.ts` に任せる。送る側と受ける側の両方が通る |
| `users/coupon-new/form-state.ts` `users/coupon-new/form-names.ts` | 発行の結果の型、送信先の型、欄の呼び名、送信の `name`。受け取り手は hidden の欄で運ぶ |
| `users/coupon-new/use-issue-values.ts` | `use-coupon-form-values.ts` をこの画面の入力欄と判断へバインドする。発行が成立したら値を空にするのは view |
| `users/coupon-new/parse-issue-form.ts` | 送られた受け取り手・クーポン・冪等キー・確認の合図を読む |
| `users/coupon-new/issue-rejection.ts` | 接続先が名指した欄をこの画面の入力欄へマッピングし、`404` で失われた受け取り手と失われた範囲の対象を見分ける |
| `users/coupon-new/issue-feedback.ts` | 受け取り手が失われたか。確認を閉じる共有の判断は view が `confirmation-feedback.ts` を使う |
| `users/coupon-new/issue-summary.ts` | 確認と発行済みの結果が出す値と読み上げ |
| `users/coupon-new/recipient.ts` | client へ渡す受け取り手の形。taint の掛かったユーザーから、画面が出す項目だけをコピーする |
| `users/coupon-new/page-content.tsx` | 受け取り手と、範囲で選べるカテゴリを取る。受け取り手が無ければ `notFound()` にする |
| `users/coupon-new/view.tsx` | 唯一の client island。送信の状態・キー・打っている値を持ち、結果が定まらないあいだは入力を止め、成立後はフォームを発行済みの結果へ差し替える |
| `users/coupon-new/breadcrumb-content.tsx` | 発行画面までの階層。受け取り手が存在しないときは経路を出さず、それ以外の理由で読めないときは名前を除いた経路に倒す |
| `users/coupon-new/ui/recipient-card/` | 受け取り手。見せるだけで、選ばせない |
| `users/coupon-new/ui/validity-fields/` | 有効期限・利用開始・最低購入額。値は呼び出し元が持つ |
| `users/coupon-new/ui/confirm-dialog/` | 確認。受け取り手を名指し、発行は取り消せないことを言う。受け取るのは `formAction` だけ |
| `users/coupon-new/ui/issued-result/` | 誰に何を発行したか。確認が閉じても残る場所。続けての発行と一覧へ戻る道を出す |
| `users/coupon-new/ui/unavailable-recipient/` | 受け取り手が受け取れない —— 読み込み時に退会済みか、送信時に失われた。一覧へ戻る道だけを出す |
| `users/coupon-new/ui/skeleton/` | 画面のローディング表示 |
| `coupons/bulk-issue/issue-rules.ts` `coupons/bulk-issue/parse-issue-form.ts` | 値引き・対象・必須の期限を確認前と Server Action で同じように読み、確認信号と冪等キーを要求する |
| `coupons/bulk-issue/issue-rejection.ts` | backend の拒否と範囲対象の喪失を入力欄へ写す |
| `coupons/bulk-issue/issue-feedback.ts` | 再送への競合の読み方 |
| `coupons/bulk-issue/issue-summary.ts` | 確認と結果が示す送信項目と復唱 |
| `coupons/bulk-issue/page-content.tsx` | 対象に選べるカテゴリを取得する |
| `coupons/bulk-issue/view.tsx` | フォーム、確認、冪等キー、結果を持ち、結果が不明な間は条件を止める |
| `coupons/bulk-issue/breadcrumb-content.tsx` | このルートの販促の階層 |
| `coupons/bulk-issue/ui/` | 確認、発行結果、ローディングの骨組み |
| `campaigns/list/query.ts` | キャンペーン一覧の URL 契約（ページ番号）とキーの呼び名 |
| `campaigns/list/read-location.ts` | 一覧の URL を位置へ読み戻す。上限は呼び出し側から受け取る |
| `campaigns/list/page-size.ts` | 1 ページに並べる件数 |
| `campaigns/list/distribution-status.ts` | 配布の 4 つの状態とその呼び名、「今」に対する判定。停止を期間より先に見て、期間は終了を含まない |
| `campaigns/list/status-tone.ts` | 配布の状態と見た目の対応 |
| `campaigns/list/row.ts` | 表に並べる 1 行の形。日時と値引きをサーバーで整形し、総数と発行済みの数から残数を出す |
| `campaigns/list/form-state.ts` `campaigns/list/form-names.ts` | 停止の結果の型・送信先の型・この画面でしか言えない文言と、送信の `name` |
| `campaigns/list/use-suspend-attempts.ts` | 行ごとの停止の試みに冪等キーを 1 つ。結果が定まらない失敗の後は保ち、応答が答えた行の試みを確定させたら手放す |
| `campaigns/list/page-content.tsx` | URL の解釈と画面の組み立て。「今」を route から受け取り、取り直す範囲をここで区切る |
| `campaigns/list/results.tsx` | 1 ページ分の取得と行へのマッピング、一覧・ページ送りの組み立て |
| `campaigns/list/view.tsx` | 配布期間の終わり方の注記。一覧本体は受け取る |
| `campaigns/list/ui/suspendable-list/` | 行・確認・結果を繋ぐレイヤー。各行の冪等キーは `use-suspend-attempts.ts` から受け取る |
| `campaigns/list/ui/table/` | キャンペーンの表。停止済みの行には操作を出さず、配り切った行はそのことを言葉で書く |
| `campaigns/list/ui/suspend-dialog/` | 停止の確認。取り消せないことと、配ったクーポンは有効のままであることを書く |
| `campaigns/list/ui/suspend-feedback/` | 停止の結果。確認が閉じても残る場所 |
| `campaigns/list/ui/submit-button/` | 停止の送信。`useFormStatus` を読むため form の子で切り出す |
| `campaigns/list/ui/skeleton/` | 表のローディング表示 |
| `campaigns/new/campaign-rules.ts` | コード・期間・上限の読み方と文言、その前後関係。送る側と受ける側の両方が通る |
| `campaigns/new/form-state.ts` `campaigns/new/form-names.ts` | 定義の結果の型、送信先の型、欄の呼び名、送信の `name` |
| `campaigns/new/use-campaign-values.ts` | `use-coupon-form-values.ts` をこの画面の入力欄と判断へバインドする |
| `campaigns/new/parse-campaign-form.ts` | 送られた定義・冪等キー・確認の合図を読む |
| `campaigns/new/campaign-rejection.ts` | コードの競合と、接続先が名指した欄を、この画面の入力欄へ写す |
| `campaigns/new/campaign-feedback.ts` | どの結果で確認を閉じるかと、再送の衝突をどう読むか |
| `campaigns/new/campaign-summary.ts` | 確認が出す値と読み上げ |
| `campaigns/new/page-content.tsx` | 範囲で選べるカテゴリを取る |
| `campaigns/new/view.tsx` | 唯一の client island。送信の状態・キー・打っている値を持ち、結果が定まらないあいだは入力を止める |
| `campaigns/new/breadcrumb-content.tsx` | 作成画面までの階層 |
| `campaigns/new/ui/period-fields/` `campaigns/new/ui/limit-fields/` | 配布期間、クーポンの有効期間、上限。値は呼び出し元が持つ |
| `campaigns/new/ui/confirm-dialog/` | 確認。定義は後から変えられないことを言う。受け取るのは `formAction` だけ |
| `campaigns/new/ui/skeleton/` | フォームのローディング表示 |
| `ui/error-state/` | 取得に失敗したときの表示。`/admin` の error 境界が使う。境界は 1 枚なので画面を名指ししない |
| `shipments/` | 発送の画面。**自分の README を持つ**（[README](shipments/README.ja.md)） |
| `inquiries/` | 問い合わせの一覧と対応。**自分の README を持つ**（[README](inquiries/README.ja.md)） |

**`feature` の宣言が掛かるのは、画面の単位で組み上げたものです**。`page-content.tsx` / `view.tsx` /
`*-section.tsx` が対象で、コンポーネントが揃って初めて成立する振る舞いを負います。**`ui/` の単一コンポーネントは
`component` の形**——そのコンポーネント 1 つのレンダリング契約と、必須の a11y 自動検査——で、
**画面を跨ぐ純関数（`summary-cards.ts` / `paths.ts` /
`analytics/period.ts` / `page-window.ts` / `coupon-discount.ts` など）は `unit` の形**——レンダリングを持たず、戻り値と分岐を直接照合する——で
確かめます。合成を持たないものへ合成のテストを課しても、確かめる相手が無いためです。

## 依存カーネル

| カーネル | 用途 |
| --- | --- |
| `adapters` | 集計・商品・購入・ユーザー・キャンペーンの取得と、画像 URL の解決。ブラウザーの入力欄が読む契約の上限は `adapters/client` から取る |
| `model` | 表示モデル（`Product` / `Purchase` / `Dashboard` / `Campaign` / `CampaignDraft` / `CouponIssueDraft`）、ページ送り、期間、数と日時の整形、クーポンの値引きと対象の文言、`ActionState`、冪等キー |
| `components` | 面を組む器（表・ページ送り・ファイル送信・離脱の警告・入力の要約） |
| `errors` | 取得と送信の失敗を、画面が出す文言へ写す |
| `logging` | 境界へ投げずにその場で受ける部分的な取得の失敗を記録する |
| `observability` | レンダリングを span に載せる |

**他 feature の `facade/` からコンポーネントを引きません。**ユーザー向けの slice と同じ対象を扱ってもコンポーネントを共有しない、
という冒頭の線引きがそのまま依存にも出ています。引くのはルートの識別子だけで、商品 1 件を眺める
ユーザー向けの画面は `products` の `facade/detail-url/` から取ります（`paths.ts` の `productDetailPath`）。

## Action 戻り値契約

**この slice の Server Action は feature の下ではなく app レイヤーにあります。**

| Action | 置き場 | 戻り値 | 成功後 | 失敗時 |
| --- | --- | --- | --- | --- |
| `uploadProductImageAction` | `src/app/admin/products/actions.ts` | `ProductImageUploadState` | 送信済みのキーを返す | 弾かれた理由を選んだ面に出す |
| `createProductAction` | 同上 | `ProductFormState` | 一覧へ `redirect` | 項目ごとの誤りを段へ戻す |
| `updateProductAction` | 同上 | `ProductFormState` | 同上 | 同上。バージョンの食い違いは言い分ける |
| `adjustProductStockAction` | 同上 | `StockFormState` | 同上 | 同上 |
| `discontinueProductAction` | 同上 | `DiscontinueProductState` | **留まり、`refresh()` で画面を取り直させ、実行が報告したことを返す** | 競合（進行中の購入）は言い分け、これも画面を取り直させる。接続先が名指しした項目はその入力欄へ返す |
| `withdrawUserAction` | `src/app/admin/users/actions.ts` | `WithdrawUserState` | **一覧は取り直させない** | 競合は言い分け、確認が閉じても残る場所に出す |
| `issueUserCouponAction` | `src/app/admin/users/actions.ts` | `IssueCouponState` | **画面に留まり**、何も取り直させない。画面は発行したものを出す | 失われた受け取り手はフォームを差し替え、失われた範囲の対象はその欄へ、接続先が名指した欄はその入力欄へ返す。`409` は同じキーのリクエストがまだ処理中と読み、入力を止めたままにする。それ以外は確認の中に出す |
| `bulkIssueCouponsAction` | `src/app/admin/coupons/actions.ts` | `BulkIssueState` | **画面に留まり**、backend が返した受給者数と枚数を示す | `409` は人数上限の確定した拒否。ただし結果が定まらないあいだの再送への `409` は、処理中の送信とも読める文言にし、入力は止めたままにする。範囲対象の喪失はその欄へ返し、結果不明の間は同じ内容とキーを保つ |
| `createCampaignAction` | `src/app/admin/campaigns/actions.ts` | `CreateCampaignState` | 一覧を取り直させてから、一覧へ `redirect` する | 使用済みのコード（競合）はコードの欄へ（結果が定まらないあいだの再送への競合は、入力を止めたまま確認の中へ）、接続先が名指した欄はその入力欄へ、それ以外は確認の中に出す。結果が定まらないあいだは入力を止める |
| `suspendCampaignAction` | `src/app/admin/campaigns/actions.ts` | `SuspendCampaignState` | 一覧に留まり、`refresh()` で一覧を取り直させる | 停止済みのキャンペーン（競合）は言い分け、これも一覧を取り直させる。確認が閉じても残る場所に出す |

**退会だけ一覧を取り直させません。**後始末が結果整合で続くため、直後に取り直しても反映前の
一覧を見せるだけになります。何が起きたかは送信の結果が伝えます。

**一覧の行の操作は一覧に留まります。** 退会も停止も 1 行に対する操作で、その結果はその一覧の中で読むため、
どちらも別の URL へ移りません。

**ユーザーへのクーポンの発行も、その画面に留まります。** 管理側にはユーザーの持つクーポンを並べる画面が無いため、移った先では
発行が起きたことを出せません。結果はその場に出し、読み込み直すと消えます。発行したクーポンは取り消せないため、もう一度
押されないよう、フォームは入力済みのまま残さず空にします。

**廃番は自分の画面を持ち、これも成立後はその画面に留まります。** 実行が何をしたかの件数はその応答にしか無く——契約に読み直す
エンドポイントは無く、もう一度実行すると 0 が報告される——移った先の画面では出せません。読み込み直して残るのは廃番の
事実（`discontinuedAt`）で、取り直した画面がそれを出します。件数は読み込み直すと消えます。

画面は Action を props で受け取るだけです。**`route` のレイアウトシェルが Action を持つ形にしてあるのは、
`page.tsx` と同じ段に置いた `actions.ts` が route のエントリポイントと 1 対 1 に対応するため**で、判定と
組み立ては feature 側（`products/parse-product-form.ts` など）が持ちます。

**画面は送信先を自分で決めません。** ここの Action はどれも `adapters/server/auth` を通して役割を確かめ、
そこへ触れてよいのは app 層だけです（`architecture.ts` の `adapters-auth` 区画）。したがって送信先は route が渡します。

## テスト観点

- [ ] 役割を持たない主体に、管理の面への導線が出ない
- [ ] 写せなかった条件が捨てられず、一覧の代わりにそのことが出る
- [ ] バージョンの食い違い（409）が、ほかの失敗と言い分けられる
- [ ] 退会済みの行に操作が出ない
- [ ] 進行中の購入が残っている間と、既に廃番の商品には、廃番が差し出されない
- [ ] 停止済みのキャンペーンの行に操作が出ない
- [ ] キャンペーンの状態は停止を期間より先に判定し、期間は終了を含まない
- [ ] 既に使われているキャンペーンコード（409）はコードの欄に出る
- [ ] 結果が定まらないあいだの再送への 409 は、コードの欄ではなく確認の中にどちらとも読める形で出し、入力は止めたまま
- [ ] 期間と上限の前後関係は送る前に出す。判定するのは引き続き接続先である
- [ ] 結果が定まらないあいだの再送は同じ冪等キーを載せ、入力は止まったまま。次に開いた画面は新しいキーを載せる
- [ ] 一括発行では、結果が定まらないあいだの再送への 409 はキーを保ち、入力を止めたままにする。キーの初回の送信への 409 は入力を解放する
- [ ] 結果が定まらない失敗に、操作が失敗したという見出しを付けない
- [ ] クーポンの発行の受け取り手は URL で決まる。画面はそれを選ぶ手段を出さず、送信は route が名指した受け取り手を載せる
- [ ] クーポンの発行の 2 つの `404` を見分ける。退会済みか存在しない受け取り手はフォームを差し替え、無くなった範囲の対象はその欄へ出し、受け取り手を読み直せないときはどちらとも言わない
- [ ] 結果が定まらないあいだ、または `409` の後に送り直したクーポンの発行は同じ冪等キーを載せる。成立後の発行は新しいキーを載せる

レイヤーの割り当て（`feature` / `component` / `unit`）は「構成」の末尾にあります。

## 認可

この配下の画面はすべて `/admin` の下にあり、二段で守られます。

1. **前捌き** — `src/proxy.ts` が cookie の session だけを読み、役割が足りないリクエストを送り返す
2. **確定認可** — `src/app/admin/layout.tsx` が `verifySession()` を通し、役割を確かめる

どの経路に何の役割が要るかは [`src/model/authz.ts`](../../model/authz.ts) が持ちます。確定認可も、
ユーザー向けのレイアウトシェルが admin へのエントリポイントを出すかどうかも、同じ `isAdmin()` を引きます。判定が別々に書かれて
いると「入れないのにエントリポイントが出ている」状態を作れてしまいます。

**役割を持たない人には導線を出しません。** 押せる場所を作らないことが出し分けであり、押した先で
断る作りにすると、管理の面がある事実だけが誰にでも伝わります。

## 条件の検証と失敗

URL から読んだ条件は、**取得エンドポイントが持つ検証**（`adapters/server/api/products` の `parseProductQuery`）を
通してから渡します。画面側で数値化などのコピーを作ると、契約を再生成しても写し方だけが古い範囲の
まま残ります。写せなかった条件は捨てず、
一覧の代わりにそのことを出します。

取得の失敗は `src/app/admin/error.tsx` が受けます。ここが無いと `global-error` まで抜け、脇の導線も
header も失われた素の画面になります。

## 契約との関係で気を付けること

**未公開の商品を並べるのは `includeUnpublished` の指定です。** admin だけが `true` を通せ、未認証は
401、役割が足りなければ 403 になります。**母集団が変わると並び順の軸も変わる**ため、ページ送りの
キーは同じ指定の中でだけ使えます（`products/list/results.tsx`）。

**廃番での絞り込み（`discontinued`）は `includeUnpublished` と併せたときだけ意味を持ちます。** 廃番の
商品は非公開なので、公開済みだけの母集団に `discontinued=true` を掛けると常に空になります。

商品の「状態」は在庫・販売の状態（在庫あり・在庫切れ・廃盤など）で、**公開の可否とは別の軸**です。
公開の可否は `publishedAt` が持ち、状態マスターでの絞り込みが効くかどうかとは関係しません。

**廃番はマスターのラベルではなく、`discontinuedAt` が持つ事実です。** 廃番にする操作はマスターの状態を
書き換えないため、廃番の商品は `在庫あり` のようなラベルを保ったまま届きます。一覧の状態の欄は
ラベルより廃番を先に出します（`products/list/row.ts`）。マスターの `廃盤` は admin が手で付けられる
表示上のラベルで、別物です。

**在庫僅少の一覧（`GetProductsLowStock`）は契約にありますが、この slice は使っていません。**入口の
数値カードとは独立した機能です。

## 関連する ADR

**`shipments/` と `inquiries/` は自分の README に自分の分を持ちます。** ここに挙げるのは
この slice 全体（分析・商品・ユーザーと、それらが共有するコンポーネント）が依存しているものです。

- [0008](../../../docs/adr/0008-frontend-responsibility.ja.md) — レイヤーの責務と import 境界。カーネルへ上げてよいものの線
- [0010](../../../docs/adr/0010-stores-kernel.ja.md) — client 状態カーネルの受入基準。1 画面の状態を上げない線
- [0014](../../../docs/adr/0014-directory-structure.ja.md) — 物理配置と co-location。画面ごとにディレクトリを作り、その中を性質で分ける
- [0015](../../../docs/adr/0015-naming-convention.ja.md) — 命名規約。フォーム項目とファイルの綴り
- [0016](../../../docs/adr/0016-type-design-discipline.ja.md) — 判別可能 union と境界での parse。条件のコピーを画面に作らない
- [0019](../../../docs/adr/0019-routing-rendering-strategy.ja.md) — レンダリング戦略。境界の粒度と client アイランドの切り方
- [0026](../../../docs/adr/0026-styling-system.ja.md) — デザイントークンとバンドごとの出し分け
- [0027](../../../docs/adr/0027-ui-component-policy.ja.md) — UI コンポーネントの方針。器の選び方と icon の閉じ方
- [0028](../../../docs/adr/0028-ui-component-interaction-seam.ja.md) — 操作の a11y シーム。ダイアログ・シート・入力のシーム
- [0032](../../../docs/adr/0032-state-management.ja.md) — 状態の置き場。入力途中を誰が持つか
- [0034](../../../docs/adr/0034-form-input-validation.ja.md) — 入力検証の UX。判定の正はバックエンドに置く
- [0035](../../../docs/adr/0035-mutation-result-notification.ja.md) — 送信結果の伝え方。一覧の外へ出す知らせ
- [0036](../../../docs/adr/0036-backend-role-separation.ja.md) — バックエンドとの責務線。集計と状態の意味を画面で決めない
- [0039](../../../docs/adr/0039-pagination-fetch-boundary.ja.md) — ページ送り / 増分取得の境界。条件を URL に載せる
- [0045](../../../docs/adr/0045-auth-frontend-seam.ja.md) — 認証の前面のシーム。導線の出し分けと確定認可の関係
- [0046](../../../docs/adr/0046-error-handling.ja.md) — エラーの扱い。`error` 境界を管理面に置く理由
- [0049](../../../docs/adr/0049-testing-strategy.ja.md) — レイヤー別のテスト責務。`feature` / `component` / `unit` の使い分け
- [0050](../../../docs/adr/0050-test-verification-methods.ja.md) — 検証の方法。a11y の自動検査
- [0051](../../../docs/adr/0051-accessibility-target.ja.md) — アクセシビリティの目標水準。色だけで区別させない
- [0052](../../../docs/adr/0052-performance-budget.ja.md) — 性能予算。client のバンドルに何を載せるか
- [0058](../../../docs/adr/0058-locale-aware-formatting.ja.md) — 日付・数値の書式

## 商品編集の器（tabs）

商品編集の画面は観点を切り替える tabs を器にします。編集で主なのは 1 か所を直すことなので、順番を持つ wizard を器にすると、直したい観点へ行くのに他の段を踏まされます。段の中身は作成画面と同じコンポーネントで、器だけが違います。
