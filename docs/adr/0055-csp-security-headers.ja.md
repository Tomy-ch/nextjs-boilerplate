> **このファイルは [`0055-csp-security-headers.md`](0055-csp-security-headers.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `0055-csp-security-headers.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `0055-csp-security-headers.md` だけです。このファイルは人間が読むための翻訳です。

# CSP・セキュリティヘッダー(実行時)

実行時のブラウザー側防御 —— **Content-Security-Policy(CSP)のポリシー本体 / enforce seam / レスポンスセキュリティヘッダーのデフォルトセットと配置先(`next.config.ts` の `headers()` vs `src/proxy.ts` vs PaaS/CDN)** を定める。[0054](0054-security-operations.ja.md) が CI / ビルド時点で払える防御(サプライチェーン・SAST・秘密スキャン)を収録するのに対し、本 ADR は **実行時(リクエスト応答時)にしか払えない防御** の本体を 1 本に束ね、局所推論の起点を集約する。

## Status

Accepted

## 背景

後付けの CSP は既存の inline script / style との衝突で最も導入コストが高く、初期に方針を固めておく価値が高い。[0022](0022-middleware-policy.ja.md) は「Proxy でヘッダー操作が可能」とのみ述べ、ポリシー本体・配置方針を持たない。

CSP 適合の検査は **CI 時点で払える**ため [0054](0054-security-operations.ja.md) が持ち、本 ADR はポリシー内容・seam・配置という **実行時本体**だけを所有する。両者は両輪であり、片側だけでは閉じない。

本リポジトリは **Next.js 16 / React 19**。`node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md` が定める前提は次のとおり。

- **nonce ベース CSP は `src/proxy.ts` で per-request に nonce を生成**し、Next.js が SSR 時に framework script・ページ JS・生成 inline・`<Script nonce>` へ自動付与する
- **nonce を使うと全ページが dynamic rendering を要求**する。静的最適化・ISR・CDN キャッシュが無効になり、**Partial Prerendering(Cache Components)とは非互換**である
- **nonce を使わない CSP は `next.config.ts` の `headers()`** で静的に付与できる。Next.js 自身の inline script(RSC payload の `self.__next_f.push`)を許すには `'unsafe-inline'` が要る。静的を保ったまま厳格化する道は hash ベース(実験的 SRI)である
- 静的なセキュリティヘッダーは **`next.config.ts` の `headers()`** で宣言的に付与でき、レンダリングモードに依存しない

## 決定

### 1. 標準準拠と非ロックインの位置づけ([0005](0005-standards-and-non-lockin.ja.md) 適用)

- CSP・各セキュリティヘッダーは **W3C / IETF の Web プラットフォーム標準**(CSP Level 3 / RFC 6797 HSTS / Referrer-Policy / Permissions-Policy / Cross-Origin-* isolation)であり、**ブラウザーが enforce する**。seam(ヘッダーを吐く場所)は Next.js のデファクト(`next.config.ts` `headers()` / `proxy.ts` のヘッダー操作)に乗る([0005](0005-standards-and-non-lockin.ja.md)・[0022](0022-middleware-policy.ja.md))が、**防御の実体は Next.js に依存しない**。
- **vendor-independent 正当性材料**(標準に乗る決定が必ず添えるもの。[0005](0005-standards-and-non-lockin.ja.md)): CSP = XSS・clickjacking・コードインジェクションへの **多層防御**(`script-src` で任意スクリプト実行を、`frame-ancestors` / `X-Frame-Options` で clickjacking を、`object-src 'none'` / `base-uri 'self'` で注入面を絞る)/ HSTS = 中間者・ダウングレード攻撃の緩和 / `X-Content-Type-Options: nosniff` = MIME スニッフィング由来の XSS 緩和 / `Referrer-Policy` = リファラー経由の情報漏洩の最小化 / `Cross-Origin-Opener-Policy` + `Cross-Origin-Embedder-Policy` + `Cross-Origin-Resource-Policy` = 別 origin との文脈共有を閉じ、Spectre 系のサイドチャネルから隔離する。**運用テスト(0005 の非ロックインの判定)**: 「Next.js を正当化から抜いても、これらのヘッダーは正当か?」→ **Yes**(任意の HTTP サーバー・CDN 上で等価に有効)。

### 2. デフォルトで敷く静的ヘッダー(レンダリングモード非依存・`next.config.ts` `headers()`)

以下は **リクエスト内容に依存しない静的ヘッダー**であり、`next.config.ts` の `headers()` で全経路に付与する。組み立ては `src/config/security-headers/security-headers.ts` が持ち、値が ENV から来るものはそこで検証済みの値から導く。静的生成・SSR いずれとも両立し、[0019](0019-routing-rendering-strategy.ja.md)「特定レンダリングモードを強制しない」を侵さない。

| ヘッダー | 値 | 備考 |
| --- | --- | --- |
| `X-Frame-Options` | `DENY` | CSP `frame-ancestors 'none'` と二重掛け。埋め込みが要るなら緩める |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | 認証の往復がクエリに `code` / `id_token_hint` を載せる([0045](0045-auth-frontend-seam.ja.md))。別 origin へは origin だけを送る |
| `X-Content-Type-Options` | `nosniff` | |
| `Permissions-Policy` | `accelerometer` / `camera` / `geolocation` / `gyroscope` / `magnetometer` / `microphone` / `payment` / `usb` を `()` | deny-by-default 寄りの最小許可。使うなら開ける。`payment` を閉じるのは決済 UI をフロントに置かない前提([0042](0042-payment-ui-seam.ja.md)) |
| `Cross-Origin-Opener-Policy` | `same-origin` | 別 origin の window から `opener` 経由で触れなくする。認証はリダイレクトで往復するため popup を要しない |
| `Cross-Origin-Embedder-Policy` | `require-corp` | 別 origin の副資源を `Cross-Origin-Resource-Policy` の無いまま読み込めなくする。**画像は `next/image` の最適化経路(同一 origin)を通るため影響を受けない。** 別 origin の iframe / script を差すなら、この値から降りる判断を伴う |
| `Cross-Origin-Resource-Policy` | `same-origin` | 自分の応答を別 origin の文書へ埋め込ませない。効くのは `no-cors` の読み込み（`<img>` / `<script>` / nested navigation）だけで、§5 の CORS で開いた `fetch` には掛からない |
| `Strict-Transport-Security` | `max-age=31536000` | **https で配信しているときだけ出す**(下記)。1 年は preload list の下限と同じ値。`includeSubDomains` / `preload` の付与と PaaS/CDN 側での終端は **ここでは定めない**(§5) |

**https で配信しているかの判定は `isServedOverTls()`(`src/config/auth/auth.schema.ts`)が持つ。** callback URL(`AUTH_REDIRECT_URI`)の scheme を読む —— あれは IdP がブラウザーを戻す先、すなわち自分の origin であり、環境の種類を別の変数で持たずに scheme を知れる唯一の既存の値である。cookie の `secure`(`docs/rules.md`「データ分類と機微情報」の「アプリ cookie は用途を接頭辞に含め、属性を用途ごとに明示する」)と同じ述語を使い、綴りを 2 つにしない。

### 3. CSP ポリシー本体(ディレクティブ基線)

CSP の **ディレクティブ基線**を本 ADR の決定として固定する(Next.js 公式の例に準拠。vendor-independent な最小権限の具体化)。

```text
default-src 'self';
script-src 'self' 'unsafe-inline';            ← 開発サーバーだけ 'unsafe-eval' を足す
style-src 'self' 'unsafe-inline';
img-src 'self' blob: <MEDIA_ORIGIN の origin>;
font-src 'self';
connect-src 'self' <APP_API_BASE_URL の origin>;
object-src 'none';
base-uri 'self';
form-action 'self' <AUTH_ISSUER の origin>;
frame-ancestors 'none';
upgrade-insecure-requests                      ← https で配信しているときだけ
```

- **`img-src` の配信元は検証済み ENV(`MEDIA_ORIGIN`)から組み立てる。** ここへ直接書くと、環境変数と設定の 2 か所が別々に動き、片方だけ直した状態を作れる。`blob:` はアップロード前の preview(`URL.createObjectURL`)が使う。`data:` は使う箇所が無いので載せない —— `placeholder="blur"` を採るなら足す
- **`form-action` に IdP の origin を含める。** ログインは form の送信で始まり、その応答が IdP へリダイレクトする。Chromium は form の送信先だけでなく、その先のリダイレクト先にも `form-action` を適用するため、`'self'` だけだと認可リクエストが止まる
- **`'unsafe-eval'` は開発サーバーだけ。** React が server 側のエラースタックをブラウザーで組み直すのに eval を使う。本番の React も Next.js も eval を使わない
- **`upgrade-insecure-requests` は https で配信しているときだけ。** http の開発環境で出すと `http://localhost` の副資源まで https へ書き換えられる
- **`connect-src` はバックエンドの origin だけを足す。** ブラウザーが往復で叩く先は BFF(`/api/*`)に限り、観測性のシグナルも中継 seam を通る([0047](0047-observability-logging.ja.md))。OTLP を直接叩かせない。例外は購読(長寿命接続)で、長寿命接続を保持しない BFF はこれを中継できず、ブラウザーが backend へ直接開く([0040](0040-runtime-communication-seam.ja.md))。**購読のエンドポイントは API と同じ origin に置かれる前提**なので、足す origin は検証済みの `APP_API_BASE_URL` から導く 1 つで済み、入力を増やさない。購読のエンドポイントが API と別の origin に置かれるなら、ここにその origin の入力を足す
- **外部オリジン**(タグマネージャー・分析 SDK 等)は、[0061](0061-cookie-consent.ja.md) の同意ゲートと連動して `script-src` / `connect-src` / `img-src` に載る。**同梱するタグマネージャーのぶんは本体が宣言し、それ以外を足すのは拡張点**とする。サードパーティスクリプト規約は `docs/rules.md`「セキュリティ」の「第三者 script は同意ゲートの裏に置く」
- **`Cross-Origin-Embedder-Policy` は降ろす。** `require-corp` は副資源に `Cross-Origin-Resource-Policy` か CORS を要求するが、タグマネージャーが注入するタグの配信元はそれを返さない。**cross-origin isolation を失うことを受け入れた結果**であり、`SharedArrayBuffer` 等の isolation を前提とする機能はこの構成では使えない。isolation が要るならコンテナー ID を空にして本ヘッダーを戻す
- **`Content-Security-Policy-Report-Only` は経由しない。** 違反は CI が実ブラウザーで検知する(§6)ので、可視化のためだけの段階導入は要らない。外部オリジンを足して衝突を見たいときの手段として残す

### 4. enforce seam = seam A(静的・`next.config.ts`)

CSP は「別ドメイン(infra / backend)の責務」ではなく **プレゼンテーションレイヤーが吐く実行時防御** なので、**名前付きの拡張点を 2 系統敷き、seam A をデフォルトにする**。

- **seam A(デフォルト・静的)= `next.config.ts` `headers()` に非 nonce CSP。** inline は `'unsafe-inline'` で許す。**レンダリングモードを固定しない**([0019](0019-routing-rendering-strategy.ja.md))。
- **seam B(opt-in・strict)= `src/proxy.ts` で per-request nonce。** `strict-dynamic` + nonce の strict CSP を敷けるが、**全ページを dynamic rendering に固定**し、静的最適化・ISR・CDN キャッシュ・Cache Components を犠牲にする。厳格な脅威モデル(`'unsafe-inline'` 禁止のコンプライアンス要件)を持つ場合に **明示的に opt-in** する拡張点として名前を与える。
- **seam A を確定した理由**: [0020](0020-cache-components-decision.ja.md) が Cache Components を採用しており、nonce はこれと両立しない。nonce をデフォルトにすると [0019](0019-routing-rendering-strategy.ja.md)「モードを強制しない」・[0022](0022-middleware-policy.ja.md)「Proxy は薄い last resort」の双方に反する。デフォルトは**開いておく**側に倒し、strict 化は選択に委ねる。
- **`script-src` の `'unsafe-inline'` は弱い許可であり、strict CSP ではない。** 静的を保ったまま厳格化する道は nonce ではなく hash ベース(Next.js の実験的 SRI)である。実験的機能は採らない([0004](0004-library-management.ja.md))。**撤回条件**: SRI が stable になり、Next.js 自身の inline script(RSC payload)を hash で許せるようになった時点で、seam A のまま `'unsafe-inline'` を外す。
- **`style-src` は `style-src-elem` / `style-src-attr` に割らない。** 属性側は Radix の popper(`position` / `transform` / `--radix-popper-*`)と `next/image`(`color: transparent`)が要素の `style` 属性へ書くため、`'unsafe-inline'` から降りられない。要素側だけ厳格にする案は、動的な内容の `<style>` 要素(`components` の chart が系列色を CSS 変数として配る)と TipTap の runtime 注入(`injectCSS`)が hash で許せず、Safari が割った指定を持たず `style-src` へフォールバックするため、費用に対して得るものが薄い。リッチテキストの sanitizer は `style` 属性を通さない(`src/model/rich-text`)ので、**「リッチテキストのために `'unsafe-inline'`」は成立しない**。**撤回条件**: chart が変数を要素の `style` 属性へ移し、TipTap を `injectCSS: false` にし、[0053](0053-browser-support.ja.md) の支持ブラウザーが割った指定を揃えて持った時点で、要素側を `'self'` へ絞る。
- seam B を採る場合も [0022](0022-middleware-policy.ja.md) の制約を守る: `proxy.ts` は薄く保ち、nonce 生成とヘッダー設定に限る。`matcher` で prefetch・静的アセット(`_next/static` 等)を除外する。

### 5. ヘッダー配置先の分担(`next.config.ts` vs `proxy.ts` vs PaaS)

| ヘッダー種別 | デフォルトの配置先 | 備考 |
| --- | --- | --- |
| 静的ヘッダー(§2) | `next.config.ts` `headers()` | リクエスト非依存。宣言的・実行時コストなし |
| 非 nonce CSP(seam A) | `next.config.ts` `headers()` | 静的・CDN 両立(デフォルト) |
| nonce CSP(seam B) | `src/proxy.ts` | per-request。opt-in。dynamic 固定 |
| **資格情報を載せたリクエストへの `Cache-Control`** | **`src/proxy.ts`** | **リクエストに依る**(下記) |
| **許可した別 origin への `Access-Control-*`** | **`src/proxy.ts`** | リクエストの `Origin` に依る。宣言は `HTTP_ALLOWED_ORIGINS`(下記) |
| **origin 検証(許可外 origin からの書き込みを 403)** | **`src/proxy.ts`** | 同じ宣言を読む。`docs/rules.md`「認可と入口」の「状態を変える要求の送信元を検証する」 |
| HSTS の終端強制 | **PaaS/CDN も可(境界 seam)** | edge で一括付与する構成もある。二重掛けの整合は配送時に確認 |

- **リクエストに依らないヘッダーを `proxy.ts` で足さない。** 前捌きを通る経路にしか載らず、静的に配れる応答が漏れる。
- **資格情報を載せたリクエストへの応答は `Cache-Control: private, no-store`。** [0056](0056-data-classification-cache-boundary.ja.md) 段 5(配信)の実体で、主体に紐づく応答が CDN / プロキシの共有キャッシュへ載り別の主体へ配られる事故を、応答ヘッダーで止める。**判定はリクエストの側で行う** —— session cookie を載せたリクエストは、その応答が何であれ主体に紐づく。画面や Route Handler ごとに書かせず、宣言を持たない handler にも届く。代償はログイン済みユーザーへの静的画面が CDN で共有されないことで、これは 0056 の優先順位(機密性 > キャッシュ効率)どおりである。framework が動的な応答に付ける `no-store` はアプリ内側の判断で、静的に固まった応答には付かない —— 主体に紐づく画面が誤って固まった回に効くのは、この段だけである。**届く範囲は `proxy.ts` の `matcher` が選ぶ経路に限る** —— 除外している `_next/static` / `_next/image` / `favicon.ico` は cookie を載せたリクエストでも framework 自身の `Cache-Control`（画像最適化は `public, max-age=...`）のまま配られる。画像最適化経路に載せるのは公開画像に限る、という前提で成立しており、主体固有の画像を `next/image` に載せるなら、この除外を見直すか配信元で `private` を返す。
- **別 origin へ開くエンドポイントは 1 つの宣言で持つ。** `HTTP_ALLOWED_ORIGINS`(`config/http`)に挙げた origin だけに、`src/proxy.ts` が BFF(`/api/*`)の応答へ `Access-Control-Allow-Origin` / `Access-Control-Allow-Credentials` / `Vary: Origin` を返し、preflight に 204 で答える。credentials を許すのは BFF のエンドポイントが session cookie で主体を判定するためで、`*` は使えない。**デフォルトは空 = 同一 origin だけ**であり、ブラウザーが往復で叩く先は BFF に限る(§3 `connect-src`)ので、この構成では宣言する相手が居ない。別 origin のフロントエンドが BFF を叩くときに、その origin を宣言する。
- **同じ宣言が書き込みの送信元を決める。** `Origin` を持つリクエストのうち、自分自身(host が `X-Forwarded-Host` / `Host` と一致)でも宣言した origin でもないものからの状態を変えるメソッド(`GET` / `HEAD` / `OPTIONS` 以外)は、handler へ届く前に 403 で止める。**自分自身の判定は host だけで行い、scheme を比べない** —— TLS を終端するリバースプロキシの後ろでは、自分が見るリクエストは http でも `Origin` は https で届く。host は `X-Forwarded-Host` を先に読み、無ければ `Host` を使う(Next.js が Server Action の送信元を確かめるのと同じ順)。一方、宣言した別 origin は **origin の完全一致**で、scheme・host・port のどれか 1 つでも違えば別物として扱う。読むだけのリクエストは止めない —— CORS ヘッダーを付けないので、ブラウザー側で応答を読めない。「読ませる相手」と「書かせる相手」を別々の宣言にすると、片方だけ開けた状態を作れる。Server Action は Next.js 自身が `Origin` と `Host` を突合しており、リバースプロキシで Host が書き換わるデプロイだけが `serverActions.allowedOrigins` を要する。判定は `src/model/cross-origin.ts` が持つ。
- **PaaS/CDN での付与は「境界 seam」**として認める(HSTS・一部の静的ヘッダーは配送層で終端する構成が現実的)。`next.config.ts` を SSOT とするが、**PaaS 側と重複・矛盾しない**ことをデプロイ時に確認する(同一ヘッダーの二重付与を避ける)。

### 6. CI 適合スライスは 0054 が持つ(本 ADR は実行時本体)

- **配信ヘッダーの有無・妥当性は DAST(OWASP ZAP baseline)が見る**([0054](0054-security-operations.ja.md))。読むのは成果物ではなく応答であり、`next.config.ts` が宣言したものと ブラウザーが実際に受け取るものは別の事実である。
- **違反の検知は E2E の見張りが持つ**(`e2e/lib/test.ts`)。CSP の違反はブラウザー自身が console へ書くため通常の console の見張りには掛からず、`securitypolicyviolation` イベントで受けて数える。全 spec・3 つのレンダリングエンジンに効く。enforce されていることは、宣言に無い配信元の script を差して違反が報告されることで示す(`e2e/journeys/csp.spec.ts`)。`Report-Only` へ緩めるとヘッダーを読むだけの検査は通るが、この spec は通らない。
- `next.config.ts` と `src/config/security-headers/` を変更した PR では、ワークフローの差分判定で E2E を実行する（[0072](0072-ci-configuration.ja.md)）。

## 禁止事項

- ❌ nonce ベース CSP(`proxy.ts`)を **デフォルト**にすること(全経路を dynamic に固定し [0019](0019-routing-rendering-strategy.ja.md)「モード非強制」と [0020](0020-cache-components-decision.ja.md) に反する。strict 化は opt-in = seam B)（強制: 散文 —— **寄せられる**（`src/proxy.ts` が `Content-Security-Policy` を綴る・nonce を生成することを gate で落とす形。seam B を opt-in するときに外す。規則は無い））
- ❌ CSP・セキュリティヘッダーを「Next.js が推奨するから」だけで正当化すること([0005](0005-standards-and-non-lockin.ja.md))（強制: 散文 —— **寄せられない**。正当化の根拠は文書の論証であり、コードに現れない）
- ❌ seam の形(nonce の載せ方・ヘッダー配置)を独自発明・中立化すること([0005](0005-standards-and-non-lockin.ja.md)。Next.js デファクト = `headers()` / `proxy.ts` に乗る)（強制: 散文 —— **寄せられない**。seam の形が独自発明かは設計の判断であり、コードの形から決まらない）
- ❌ `proxy.ts` に nonce 生成・ヘッダー設定以外の業務ロジックを書くこと([0022](0022-middleware-policy.ja.md) 薄い境界)（強制: 散文 —— **寄せられない**。何が業務ロジックかはレイヤーの責務の判断であり、コードの形から決まらない）
- ❌ リクエストに依らないヘッダーを `proxy.ts` に置くこと(静的に配れる応答から漏れる)（強制: 散文 —— **一部寄せられる**。§2 の静的ヘッダー名を `src/proxy.ts` が綴ることは静的に検出できるが規則は無い。任意のヘッダーがリクエストに依るかは実装の意味で決まる）
- ❌ CSP を「別ドメインの責務」として沈黙で省略すること(プレゼンテーションレイヤーの実行時防御。seam A/B を名前付きで敷く)
- ❌ `script-src` / `style-src` に `'unsafe-inline'` を残したまま「strict CSP を敷いた」と称すること(弱い許可の明示。strict を謳うなら nonce か SRI へ)（強制: 散文 —— **寄せられない**。「strict CSP を敷いた」と称するのは文書や説明の主張であり、コードに現れない）
- ❌ 配信元(`MEDIA_ORIGIN` / `AUTH_ISSUER`)を CSP へ直接書くこと(検証済み ENV から組み立てる)（強制: `src/config/security-headers/security-headers.test.ts`（環境ごとに異なる配信元が img-src / form-action へ写ることを見る））
- ❌ 主体に紐づく応答の `Cache-Control` を画面や handler ごとに書くこと(`proxy.ts` がリクエストの側で一律に付ける)
- ❌ `Access-Control-Allow-Origin: *` や、CORS の許可と書き込みの許可を別々の宣言で持つこと(§5)（強制: `src/proxy.test.ts` が宣言した origin にだけ CORS ヘッダーを返すことを落とす。CORS と書き込みの許可を別の宣言に割ることは散文 —— **寄せられない**。宣言が 1 つかは設定の意味で決まる）
- ❌ Route Handler ごとに CORS ヘッダーや origin 検証を書くこと(`proxy.ts` が宣言から一律に付ける)

## 補足

- **CSRF / Server Actions の origin 検証**(`serverActions.allowedOrigins` / SameSite cookie 前提)は **`docs/rules.md`「認可と入口」の「状態を変える要求の送信元を検証する」(主 Rationale [0036](0036-backend-role-separation.ja.md))** に置き、本 ADR には**同居させない**。本 ADR は CSP・レスポンスヘッダーの実行時本体に射程を限る。
- 本 ADR は [0062](0062-documentation-operations.ja.md) のタクソノミーで **decision** 分類に属する。日常強制される rule(「セキュリティ」の「第三者 script は同意ゲートの裏に置く」・「`dangerouslySetInnerHTML` は原則禁止する」等)は `docs/rules.md` 側に置き、本 ADR を Rationale として逆参照する。

## 関連 ADR

- [0005-standards-and-non-lockin.md](0005-standards-and-non-lockin.ja.md) — 標準準拠(seam は Next.js デファクトに乗る)+ 非ロックイン正当化(vendor-independent 材料の必須記載)。本 ADR の判断軸
- [0054-security-operations.md](0054-security-operations.ja.md) — CI/ビルド時点の防御(shift-left)。CSP 適合の CI ゲート(§3.5)を持つ
- [0056-data-classification-cache-boundary.md](0056-data-classification-cache-boundary.ja.md) — データ分類とキャッシュ境界。段 5(配信)の実体を本 ADR §5 が持つ
- [0022-middleware-policy.md](0022-middleware-policy.ja.md) — `proxy.ts` = 薄い last resort。seam B と `Cache-Control` の実装制約
- [0019-routing-rendering-strategy.md](0019-routing-rendering-strategy.ja.md) — レンダリングモード非強制。nonce CSP をデフォルトにしない根拠
- [0020-cache-components-decision.md](0020-cache-components-decision.ja.md) — Cache Components を採用している。nonce と非互換のため seam A を確定する根拠
- [0042-payment-ui-seam.md](0042-payment-ui-seam.ja.md) — 決済 UI はフロントに置かない。`Permissions-Policy` の `payment` と `Cross-Origin-Embedder-Policy` の前提
- [0061-cookie-consent.md](0061-cookie-consent.ja.md) — 同意ゲート(外部スクリプトの CSP allowlist と連動)
- [0040-runtime-communication-seam.md](0040-runtime-communication-seam.ja.md) — 購読はブラウザーが backend へ直接開く。`connect-src` にバックエンドの origin を足す理由
- [0036-backend-role-separation.md](0036-backend-role-separation.ja.md) — CSRF/origin 検証(`docs/rules.md`「認可と入口」の「状態を変える要求の送信元を検証する」)の主 Rationale(本 ADR には同居させない)
