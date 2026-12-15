> **このファイルは [`scope.md`](scope.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `scope.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `scope.md` だけです。このファイルは人間が読むための翻訳です。

# プロジェクトスコープ

このリポジトリが**どのようなチーム・システムに向けて設計されているか**と、**想定していない用途**を
述べる。根拠は各 ADR が持ち、ここは線だけを引く。

## 想定チーム

次を理解しているチームを想定する。

- Next.js 16 の App Router と React 19 —— Server Components をデフォルトとし、`"use client"` を bundle の
  境界として扱うレンダリングモデル（[0019](../adr/0019-routing-rendering-strategy.ja.md) / [rendering.md](../design/rendering.ja.md)）
- OpenAPI を契約とする API の**消費側**の開発 —— 契約から型と検証を生成し、手書きでコピーしない
  （[0036](../adr/0036-backend-role-separation.ja.md) / [0038](../adr/0038-api-type-generation.ja.md)）
- 機能スライスとカーネルによる責務分離と、それを機械で守る境界検査
  （[0007](../adr/0007-adopted-architecture.ja.md) / [0008](../adr/0008-frontend-responsibility.ja.md)）
- pnpm / mise / biome を軸にしたツールチェーン
  （[0001](../adr/0001-package-manager.ja.md) / [0003](../adr/0003-version-manager.ja.md) / [0002](../adr/0002-formatter-linter.ja.md)）
- Tailwind とデザイントークン、shadcn/ui のコピーイン形態
  （[0025](../adr/0025-styling-strategy.ja.md) / [0027](../adr/0027-ui-component-policy.ja.md)）
- 基本的なセキュリティ境界 —— CSP、秘密の置き場、`NEXT_PUBLIC_` の外へ出るものの理解
  （[0055](../adr/0055-csp-security-headers.ja.md) / [0017](../adr/0017-environment-variable-management.ja.md)）

ADR を読んで自分のプロジェクトの判断として書き換えられるメンバーがいることを前提にする。同梱する
判断はどれも覆せる形で記録してあり、覆すときは ADR を上書きするか supersede する
（例: [0006](../adr/0006-no-docker.ja.md) の自己ホスト化）。

## 想定する開発方式

AI コーディングエージェントと共に作業する前提で、エージェント契約（`AGENTS.md`）と作業手順のスキルを
同梱する（[0071](../adr/0071-agents-md-policy.ja.md) / [0073](../adr/0073-claude-skills-operations.ja.md) /
[0074](../adr/0074-claude-skills-development.ja.md)）。手動での開発を妨げない。エージェント向けの手順は
スキルが持ち、人向けの手順は README と [playbook.md](../playbook.ja.md) が持つ。

これはアプリケーションについては何も述べていない。ランタイム・ビルド・テスト・契約・CI はいずれも
AI 無しで成立する。

## 想定システム

- **プレゼンテーションレイヤーとしての Next.js。** UI レンダリングと薄い BFF が責務で、ビジネスロジック・ドメインモデル・永続化は
  別リポジトリのバックエンドが持つ（[0006](../adr/0006-no-docker.ja.md) / [0036](../adr/0036-backend-role-separation.ja.md)）
- **契約の所有者が別にいるシステム。** 契約は OpenAPI で、バックエンドが所有し、こちらはその消費者に徹する
- **PaaS または静的 CDN へ配るシステム。** SSR / SSG / ISR のどれも取れるが、self-host のコンテナー配送は
  第一級のデプロイ先にしない（[0006](../adr/0006-no-docker.ja.md)）
- **認証を外部の IdP に委ねるシステム。** 資格情報は検証せずに中継し、認証画面の意匠だけを所有する
  （[0045](../adr/0045-auth-frontend-seam.ja.md)）
- **長期に保守される、画面の多いアプリケーション。** レイヤーごとの README・画面の仕様書・境界検査・100% の
  テストゲートは、画面が増えても置き場の判断がぶれないために在る
  （[0065](../adr/0065-spec-driven-development.ja.md) / [0049](../adr/0049-testing-strategy.ja.md)）

同梱するライブラリは「プレゼンテーションレイヤーに汎用・常用のもの」までで、用途に依存するもの（i18n / PWA / 決済 / 分析
等）は拡張点の座標だけを持つ（[0006](../adr/0006-no-docker.ja.md)）。内訳は [out-of-scope.md](out-of-scope.ja.md)。

## 想定していない用途

- **フルスタックの Next.js。** `src/` に DB 接続・ORM・業務ルールを持ちたいシステム。ロール境界の外で
  あり、拡張ではなく再評価になる（[0006](../adr/0006-no-docker.ja.md)）
- **最小構成で始めたいプロジェクト。** `{app, components, hooks, lib}` で済ませたい規模には、レイヤー別
  README・境界検査・スキルという足回りが過剰に映る（[0007](../adr/0007-adopted-architecture.ja.md) の不採用パターン）
- **粒度や別の語彙で UI を分類したいチーム。** Atomic Design / Feature-Sliced Design は責務の名前と
  二重になるため採らない（同上）
- **フロントで業務判断を持ちたいシステム。** 契約が返さない値を導出したり、サーバーが区別しない失敗を
  画面で区別したりする設計は、この構成の上では規則のコピーになる（[0036](../adr/0036-backend-role-separation.ja.md)）

## アーキテクチャ前提

- **機能スライス × プレゼンテーションレイヤーカーネル。** `features` を第一軸に、`app` / `components` / `model` /
  `adapters` / `capabilities` / `stores` / `config` / `errors` / `logging` / `observability` の横断
  カーネルを持つ（[0007](../adr/0007-adopted-architecture.ja.md) / [0014](../adr/0014-directory-structure.ja.md)）
- **依存は内向きのみ**で、ESLint の境界検査が CI で強制する（[0008](../adr/0008-frontend-responsibility.ja.md)）
- **App Router 単独、Server Components デフォルト。** Server Action は feature の `actions.ts`、page は薄い
  driving adapter（[0019](../adr/0019-routing-rendering-strategy.ja.md)）
- **他のレイヤーが握る問題を、こちらで予防的に手当てしない。** 上流由来の値を網羅的に無害化し直すのは
  設計目標に入れない。ただしセキュリティ上の懸念はこの原則の外にある
  （[0007](../adr/0007-adopted-architecture.ja.md)、他のレイヤーが持つ問題を先回りして扱わない原則）
- **環境は stand-alone と cloud の 2 群。** `local` / `ci` は何も契約せずに全画面が動き、`dev` /
  `stg` / `prd` は自分の IdP / API へ向く（[0006](../adr/0006-no-docker.ja.md) 環境の定義）
