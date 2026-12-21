> **このファイルは [`0001-package-manager.md`](0001-package-manager.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `0001-package-manager.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `0001-package-manager.md` だけです。このファイルは人間が読むための翻訳です。

# パッケージマネージャー管理方針

本プロジェクトでは、Node.js のパッケージマネージャーとして **pnpm** を採用する。

本ドキュメントでは、パッケージマネージャーの利用方針および運用ルールを定義する。

## Status

Accepted

## 採用理由

### 1. 再現性の担保

pnpm は lockfile（pnpm-lock.yaml）の決定性が高く、以下の環境で同一の依存関係を再現できる。

- ローカル開発環境
- CI/CD
- AIエージェントによる実行環境

### 2. 厳格な依存関係管理

pnpm はフラットではない node_modules 構造を採用しており、未宣言依存の利用を防ぐ。

これにより：

- 意図しない依存関係の混入を防止
- モジュール境界の明確化
- 設計品質の向上

### 3. パフォーマンス

- グローバルストアによる高速インストール
- 重複依存の排除によるディスク効率向上

### 4. モノレポ対応

pnpm workspace により、将来的な構成拡張（モノレポ化）にも対応可能。

## バージョン管理

Node.js および pnpm のバージョンは `mise.toml` で **単一ソース (SSOT)** として宣言する。
ローカル開発では [mise](https://mise.jdx.dev/) を用いてこの宣言通りのバージョンを取得する。
CI の配送方針はそのレイヤーのネイティブ手段に委ねる（配送層に Docker は用いない。[0006-no-docker.md](0006-no-docker.ja.md)。詳細は [0003-version-manager.md](0003-version-manager.ja.md) を参照）。

現在の固定バージョンは [`mise.toml`](../../mise.toml) の `[tools]` を参照する。

ローカルへのインストールは以下のコマンドで一括実行する。

```bash
mise install
# もしくは
make install-tools
```

## 基本コマンド

### 依存関係インストール

```bash
pnpm install
```

### lockfile を厳密に使用する（CI）

```bash
pnpm install --frozen-lockfile
```

### 依存関係追加

```bash
pnpm add <package>
pnpm add -D <package>
```

## CI における利用

CI は lockfile を固定して依存関係をインストールする。共通の [`setup-deps`](../../.github/actions/setup-deps/action.yaml) が pnpm のストアをキャッシュし、`pnpm install --frozen-lockfile --ignore-scripts` を実行する。

> 配送層に Docker は用いない（[0006-no-docker.md](0006-no-docker.ja.md)）。本リポジトリはプレゼンテーションレイヤー アプリケーション基盤として PaaS / 静的 CDN 配送を主想定とし、アプリ本体配送用の `Dockerfile` は同梱しない。

## 禁止事項

- npm / yarn の使用は禁止（強制: `lockfile-drift` job（`pnpm install --frozen-lockfile`）が npm / yarn で足した依存による lockfile の不整合を落とす。package-lock.json / yarn.lock のコミットと scripts・workflow 内の npm / yarn 呼び出しは綴りで落とせるが規則は無い。手元で打つ npm / yarn は散文 —— **寄せられない**。コードに現れない）
- lockfile（pnpm-lock.yaml）の手動編集は禁止（強制: `lockfile-drift` job（`pnpm install --frozen-lockfile`）が package.json と食い違う手編集を落とす。package.json の範囲を満たしたままの手編集は散文 —— **寄せられない**。pnpm が解決した行と区別できない）
- 未宣言依存に依存した実装は禁止

## 補足

pnpm は厳格な依存関係管理を行うため、npm や yarn で動作していたコードがエラーになる場合がある。

その場合は：

- 必要な依存関係を明示的に追加する
- パッケージの依存構造を見直す

## 今後の拡張

- モノレポ構成時は `pnpm workspace` を利用する
- Turborepo / Nx との統合を検討可能
