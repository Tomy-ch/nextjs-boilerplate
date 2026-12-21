> **このファイルは [`README.md`](README.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `README.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `README.md` だけです。このファイルは人間が読むための翻訳です。

# auth

認証の境界です。session の封緘と復元、IdP との往復、確定認可のエントリポイントを持ちます。

## 親と違う点

親（`src/adapters/`）は `integration` を宣言しています。あれは
[0049](../../../../docs/adr/0049-testing-strategy.ja.md) の「HTTP 境界のみを対象とし、内側は mock、
型と形をアサートする」要求で、**外部通信を持つモジュールにだけ意味があります**。

この区画で外部通信を持つのは 3 つだけです。

| 外部通信を持つ（`integration`） | 持たない（`unit`） |
| --- | --- |
| `oidc-discovery.ts` / `default-session-resolver.ts` / `development-token.ts` | `pkce.ts` / `random-token.ts` / `seal-key.ts` / `session-cookie.ts` / `session.ts` / `resolver.ts` / `optimistic-session.ts` / `test-session.ts` / `test-session-record.ts` / `development-session-resolver.ts` / `development-authorization-code.ts` / `development-access.ts` |

宣言を `unit` にしているのは、多数派がそちらであるためです。上の 3 つは HTTP 境界を持つので
`integration` の要求も併せて満たします。判定は「そのモジュールが外へ出るか」で行い、
ディレクトリの位置では決めません。`development-session-resolver.ts` はデフォルト Resolver を組み立てますが、
自分では外へ出ません（`startAuthorization` が返すのは同じオリジンの面です）。

## 受け入れるもの

- session の保管形式と、その封緘・復元
- IdP との往復（Discovery / 認可要求 / トークン交換）と、送り出す先の組み立て（認可・ログアウト）
- 確定認可のエントリポイント（`verifySession()`）と、Bearer の取り出し口

## 受け入れないもの

- 保護ルートの判定・`returnUrl` の検証・役割による認可。方式が変わっても変わらないため、
  Resolver の外（`model` と `proxy.ts`）が持ちます（[0045](../../../../docs/adr/0045-auth-frontend-seam.ja.md)）
- `SessionRecord` を外へ出すこと。Access Token を含むため、内側へ渡すのは `Session` だけです。
  ただし **ID Token はログアウトの送り先に埋めて外へ出します** —— RP-Initiated Logout は
  `id_token_hint` をユーザーのブラウザー経由で IdP へ届ける手順で、届かないと終わらせられません。
  出るのはこの 1 用途だけで、Access Token は今も外へ出しません

## client へ渡さないものの登録

`session.ts` が復元する記録には Access Token と ID Token が入ります。復元した時点で
[taint](../taint/taint.ts) に登録するので、記録をそのまま Client Component へ渡すとレンダリングが落ちます。
暗号化の鍵を導出する秘密値（`AUTH_SESSION_SECRET`）は読む側である `resolver.ts` が登録します —— `config` は
`imports-allowed: []` で react を持ち込めないためです（[0017](../../../../docs/adr/0017-environment-variable-management.ja.md)）。

内側のレイヤーへ渡してよいのは `verifySession()` が返す身元だけ、という約束が主で、登録はそこを抜けた
ときに実行時で捕まえる補助です。

## 差し替え点

`session-resolver.ts` の `SessionResolver` が唯一の差し替え単位です。自社方式へ移るときは
`resolver.ts` が返す実装を替えます。cookie を扱う側は封緘された文字列しか触らないため、方式が
変わっても書き直しになりません。

同梱するのは 2 つです。

| 実装 | いつ選ばれるか |
| --- | --- |
| `default-session-resolver.ts` | デフォルト。Authorization Code + PKCE で実在の IdP と往復する |
| `development-session-resolver.ts` | `AUTH_MODE=dev` かつ開発専用のエンドポイントが開く環境。IdP の代わりに `/dev/session` へ送り出す |

**開発用は面を狭めません。** 送り出す先と、認可コードの交換だけを差し替え、封緘・復元はデフォルト
実装をそのまま借ります。cookie の形が方式で変わると、片方で作った session をもう片方が読めなくなり、
環境変数を切り替えただけで入り直しが要ります。

**選ぶ判定は環境と併せます**（`resolver.ts`）。`AUTH_MODE` だけを条件にすると、設定を誤って実環境へ
`dev` を与えた瞬間に、IdP を通らずに任意の役割で入れる経路が公開ドメインで開きます。

**開発用の認可コードは、発行元の要求へ束ねます。** 指定だけを封緘すると、コードを持っている側が
自分で新しい往復を始めて交換できてしまいます（一時状態の消費が止められるのは「自分の往復を自分で
もう一度使うこと」だけ）。実在の IdP では PKCE の検証子が同じ役目を負っており、その性質を開発用の
経路でも保ちます。

<!-- sample:begin -->
## ローカルの所有ログイン

ローカル専用の接続を設定すると所有ログインが有効になります。ブラウザには試行の参照とフォーム識別子を渡し、
最新の継続値は消費または失効するまでサーバーに置きます。認証開始、発行、federation の callback、登録後の継続、
ログアウトで同じ世代を照合します。Bearer を渡す前にも現在の世代を確認します。ローカルのプロセスを再起動すると世代は失われます。

画面から見える動作は[ログインの機能要件](../../../../docs/spec/route/auth/login/page.function.ja.md)を参照してください。

<!-- sample:end -->

## 隣に置くもの

- 認証の往復のエンドポイントは [`src/app/api/auth/`](../../../app/api/auth)
- エントリポイントの楽観判定は [`src/proxy.ts`](../../../proxy.ts)

## 関連する ADR

この区画のコードが依存する決定です。**コメントからは ADR を直接指さず、このセクションを辿ります**
（[docs/rules.ja.md](../../../../docs/rules.ja.md#comments)）。レイヤー全体の一覧は
[親の README](../../README.ja.md) が持ちます。

- [0045](../../../../docs/adr/0045-auth-frontend-seam.ja.md) — 認証の前面の seam。IdP を検証せず資格情報を中継し、サインインの面は自分で持つこと
- [0017](../../../../docs/adr/0017-environment-variable-management.ja.md) — secret の読み方と、client へ渡せない値を登録する口
- [0036](../../../../docs/adr/0036-backend-role-separation.ja.md) — 身元の扱いと、認可の判断をバックエンドから奪わないこと
- [0022](../../../../docs/adr/0022-middleware-policy.ja.md) — エントリポイント（`proxy.ts`）が持てるのは楽観判定までであること
- [0008](../../../../docs/adr/0008-frontend-responsibility.ja.md) — レイヤーの責務と import 境界
- [0049](../../../../docs/adr/0049-testing-strategy.ja.md) — レイヤー別の検証責務（`integration` が掛かる範囲）
