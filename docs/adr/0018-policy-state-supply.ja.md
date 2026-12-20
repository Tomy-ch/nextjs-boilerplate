> **このファイルは [`0018-policy-state-supply.md`](0018-policy-state-supply.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `0018-policy-state-supply.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `0018-policy-state-supply.md` だけです。このファイルは人間が読むための翻訳です。

# ポリシー状態(consent / feature-flag)の供給方針

[0009](0009-capabilities-kernel.ja.md) は「ポリシー状態(consent / feature-flag)は `capabilities` に置かず各 seam が所有」と定めるが、その供給点 —— `useConsent()` 相当(サードパーティスクリプトの同意ゲートと analytics の consent gating が消費する)・`useFlag()` 相当 —— は、`capabilities`(runtime 限定)にも `components`(純 UI)にも `model`(表示ロジック)にも `feature`(単一・`features↔features` 禁止)にも座らない。

本 ADR は、この供給を **新カーネルを立てずに既存カーネルの合成で** 定める([0011](0011-adapters-server-client-split.ja.md) の adapters/client を土台とする)。

## Status

Accepted

## 背景

server 側の供給([0037](0037-bff-api-integration.ja.md) の adapters)だけでは、client 供給の半面が残る。`features/consent` のような feature 化は `features↔features` 禁止([0008](0008-frontend-responsibility.ja.md))で他 feature から参照できず不成立。[0011](0011-adapters-server-client-split.ja.md) が adapters に client 面を持つことで、本 ADR の解決が成立する。

## 決定: 3 分解して既存カーネルへ(新カーネル不要)

consent / flag の供給を 3 つに分解し、それぞれ既存の家へ置く:

| 分解要素 | 家 | 内容 |
| --- | --- | --- |
| **① 生の値の読み** | `adapters` source 境界 | server は `cookies()`([0012](0012-app-layer-elements.ja.md) の route-segment / route-handler)/ client raw は `capabilities`([0009](0009-capabilities-kernel.ja.md))。**反応的な横断ケースだけは ③ の `stores` が自分で読む**(下記「家の決まり方」) |
| **② セマンティクス + no-op デフォルト** | `adapters` の source adapter に同居 | **seam 成果物** = 「未同意で全 gate」の consent デフォルト(同意ゲートと analytics の consent gating が消費)/ flag のデフォルト。gate 述語は純関数。**起動 / ビルド境界も消費する場合は `model`**(下記) |
| **③ ツリーへの供給** | デフォルト = **stateless**(RSC が読み props で配る) | [0032](0032-state-management.ja.md)(Server state = RSC fetch デフォルト)に忠実。反応的が要る横断ケース(同意バナー操作の即時反映等)は横断 client 状態として `stores`([0010](0010-stores-kernel.ja.md) / Zustand)に置く(Provider を要する形を採るときの mount は [0013](0013-layout-shell-mount.ja.md)。store は Provider を要さない module singleton である) |

### 家の決まり方(依存マトリクスが先に決める)

上の表はデフォルトであり、**`architecture.ts` の依存マトリクスが許さない組み合わせはデフォルトより優先して次の形を採る**。マトリクスは強制される側なので、表がそれと食い違えば表に従える実装が存在しない。

- **① が `stores` へ移る条件**: 値が「**初回レンダリングより前に同期で要る**」かつ「**反応的**」の両方を満たすとき。`stores` は `capabilities` を import できず(`stores → model / errors / config`)、`capabilities` が公開するのは hook なので Zustand の初期化子から呼べない。この 2 条件が揃う値は `stores` が生の読み書きごと持つ。同意ゲートを閉じておくために、同意状態の初期値は同期的に参照できる未読とする。保存済みの選択をマウント後に読む時期は [0061](0061-cookie-consent.ja.md) が定める
- **② が `model` へ移る条件**: **起動 / ビルド境界**(`proxy.ts` 等)も同じ述語を消費するとき。それらは `adapters` を import できないため(`proxy → model / config / errors`)、`adapters` へ置くと [0061](0061-cookie-consent.ja.md) が cookie 操作を置けと定める場所から届かない。判定と綴りを 1 か所に保つには `model` が唯一の交点になる(`model/session.ts` / `model/authz.ts` と同型)
- どちらの条件も満たさない値は表のデフォルトどおり `adapters` / `capabilities` に置く

これにより [0009](0009-capabilities-kernel.ja.md) の「seam が所有」の**物理 = `adapters` source adapter + no-op デフォルト + stateless props(反応的な横断ケースのみ `stores`)** が確定する。consent は [0061](0061-cookie-consent.ja.md) が**軽量機構 + スクリプトゲート + ゲートの裏のタグマネージャーを本体同梱**とし(CMP 本体は非同梱。計測製品そのものはコンテナーの中身として選ぶ —— ゲートの先に同梱するのはタグマネージャーというコンテナーだけである)、flag ライブラリ本体は同梱しない([0044](0044-dynamic-feature-flag-seam.ja.md))。本 ADR は**その供給方針(seam)**を定める。0061 の gate 述語はこの供給経路に乗る。

## 禁止事項

- ❌ ポリシー状態を **デフォルトで** client store に持つこと(デフォルトは stateless props = RSC が読み props で配る。[0032](0032-state-management.ja.md))。反応的な横断ケース(同意バナー操作の即時反映等)に限り `stores`([0010](0010-stores-kernel.ja.md) / Zustand)を用いてよい（強制: 散文 —— **寄せられない**。反応的な横断ケースかどうかは要件の判断で、store の形からは決まらない）
- ❌ 依存マトリクスが許さない配置を、表のデフォルトを理由に実装へ要求すること(「家の決まり方」。表とマトリクスが食い違うときはマトリクスが勝ち、表の側を直す)
- ❌ consent / flag の値取得を各 feature / component に直書きすること(source adapter へ集約)（強制: 散文 —— **一部寄せられる**。`document.cookie` の読みと `next/headers` の `cookies` の import を `features` / `components` で落とす形は書けるが規則は無い。flag の出所は用途依存で、取得の形が決まらない）
- ❌ ポリシー状態を `capabilities` に置くこと(runtime 能力に限る。[0009](0009-capabilities-kernel.ja.md))（強制: 散文 —— **寄せられない**。値がポリシー状態か runtime 能力かは意味で決まり、hook の形からは決まらない）

## 補足

- 本 ADR は供給の**方針**を定める。flag の具体実装(どのソース・どの gate 粒度)は用途依存であり、本体が備えるのは供給経路と gate 述語まで。**consent はこれに当たらない** —— [0061](0061-cookie-consent.ja.md) が軽量機構そのもの(保持・バナー・ゲート・計測 id の発行)を本体同梱と定めており、供給経路だけを置く対象ではない

## 関連 ADR

- [0011-adapters-server-client-split.md](0011-adapters-server-client-split.ja.md) — adapters/server・adapters/client(source adapter の土台)
- [0009-capabilities-kernel.md](0009-capabilities-kernel.ja.md) — ポリシー状態を退去させた元(client raw 読みの家)
- [0008-frontend-responsibility.md](0008-frontend-responsibility.ja.md) — `features↔features` 禁止(feature 化不成立の根拠)
- [0037-bff-api-integration.md](0037-bff-api-integration.ja.md) — server 面の供給先(adapters・runtime config の逃し先)
- [0061-cookie-consent.md](0061-cookie-consent.ja.md) — consent の軽量機構 + スクリプトゲート(本 ADR はその状態供給の seam)
- [0044-dynamic-feature-flag-seam.md](0044-dynamic-feature-flag-seam.ja.md) — 動的 feature flag seam(本 ADR の供給の物理を土台に結線)
- [0048-client-observability.md](0048-client-observability.ja.md) — consent gate の主消費者(プロダクト分析は本 ADR の gate 述語で gate)
- [0032-state-management.md](0032-state-management.ja.md) — stateless 供給デフォルトの根拠
- [0010-stores-kernel.md](0010-stores-kernel.ja.md) — 反応的な横断 consent / flag 状態の置き場(Zustand)
- [0013-layout-shell-mount.md](0013-layout-shell-mount.ja.md) — 反応的供給で Provider を要する形を採るときの mount
