> **このファイルは [`0070-git-hooks.md`](0070-git-hooks.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `0070-git-hooks.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `0070-git-hooks.md` だけです。このファイルは人間が読むための翻訳です。

# Git hook 運用方針

本プロジェクトでは、ローカル開発における自動検査の枠組みとして **lefthook** を採用する。
hook の役割は、**push した後では止められないものを止める**ことである。ほかの検査はすべて CI が持ち、判定も CI が正とする。

## Status

Accepted

## 採用理由 / 目的

- 取り消せない事故 —— push された秘密、届いた時点で GitHub が走らせるワークフロー —— を、手元から出る前に止める
- commit と push を速く保ち、hook を飛ばす理由を誰にも与えない
- 設定ファイル (`.lefthook.yaml`) で hook の挙動を SSOT 化し、`.git/hooks/` への直接書き込みや個別 shell スクリプトの散在を避ける
- これらの検査が最初から動く状態を引き継げるようにする

## 採用ツール

[lefthook](https://github.com/evilmartians/lefthook) を採用する。

インストールは npm devDependency 経由 (`pnpm add -D lefthook`)。バージョンは exact pin とする ([0004](0004-library-management.ja.md) のコア dev ツール扱い)。

### lefthook を選んだ理由

| 観点 | lefthook | husky |
| --- | --- | --- |
| 設定 | YAML 1 ファイル | shell script ファイル群 |
| 並列実行 | `parallel: true` で標準対応 | 自前で実装 |
| 配布 | npm package 内に単一バイナリ同梱 | node スクリプト |
| 起動コスト | Go 実装で高速 | shell + node |

設定の集約と起動コストの観点で lefthook を採る。`.git/hooks/` への symlink 配置は `pnpm exec lefthook install` で行い、配置自体も再現可能にする。

## hook 段階の責務分担

| 段階 | 目的 | 想定処理 | 速度目標 |
| --- | --- | --- | --- |
| commit-msg | 「規約外のコミットメッセージを積ませない」 | commitlint ([0069](0069-git-workflow.ja.md) の prefix 11 種を検証) | < 5 秒 |
| pre-push | 「取り消せないものを push しない」 | push のたびに、秘密スキャン (`make secret-scan` = push する ref すべての、push 予定コミット)。検査対象のファイルに push が触れるときは、ワークフローを走らせても安全かの検査 —— action の固定 (`make actions-pin-check`) / image の固定 (`make images-pin-check`) / 通信の許可リスト (`make egress-check`) / PR コメントに秘密が載らないこと (`make actions-comment-secret-lint`) | < 5 秒 |
| post-checkout / post-merge | 「ベースライン画像の実体を、指し先から取り残さない」 | サブモジュールの同期 (`make baseline-sync`)。移動と pull のたび | < 1 秒 |
| post-commit | 「実装が形になった瞬間を、後から言えるようにする」 | 開発のウィンドウへの打刻 ([0081](0081-development-window-as-feedback-unit.ja.md))。追跡外の `tmp/` へ 1 行書くだけ | < 0.1 秒 |
| (CI) | 権威ある検査 | lint / 型 / test / build / e2e 等 | 制約なし |

- **pre-commit の段は無い。** commit の時点では何も手元から出ておらず、そこで見つかるものは後のコミットで直せる
- **検査を hook に置くかは、「CI が報告してからでは手遅れか」の 1 点で決める。** lint・型チェック・テスト・生成物の突合は手遅れにならない。後のコミットで直せるし、merge は CI を待つ。hook でも走らせれば同じ時間を 2 度使い、複数のセッションが分け合う機械では、二重の実行そのものが変更と無関係な失敗を作る
- **commitlint を残すのは、CI に対応する検査が無いためである。** push 済みの件名を直すには履歴の書き換えが要り、本リポジトリはそれを禁じている
- **ワークフローの検査を残すのは、GitHub が push されたバージョンのワークフローをすぐに走らせるためである。** 固定していない action、通信の許可リストが無い job、PR コメントに届く秘密を CI が報告する頃には、そのワークフローはもう走っている
- **zizmor・actionlint・shellcheck は CI に置く。** push されたワークフローにそれらが見つけるものは、さらに別の入力が届いて初めて害になり、merge はそれらを待つ
- pre-push の commands は `parallel: true` で並列実行する。互いに独立している
- **秘密スキャンを pre-push に置く理由**は、秘密が push された時点で「リモートに残る」不可逆な事故になるためである。**この段階でしか「送られるコミット範囲」が確定しない**点も pre-push を選ぶ根拠になる。commit 段階では、その commit が最終的に push されるか・後続 commit で消されるかがまだ決まらない（スキャン対象の決め方そのものは [0054](0054-security-operations.ja.md) が正）
- **依存脆弱性スキャン (`make trivy-fs`) は hook に接続しない**。hook に載せてよいのは「当事者がその場で解消でき、かつ変更と共に結果が決まる」検査に限られる。依存の脆弱性はどちらも満たさない（上流待ちで解消できず、CVE の公開だけで結果が変わる）ため、報告は PR コメント・ブロックは昇格ゲートが持つ（判断の全文は [0054](0054-security-operations.ja.md)）
- 速度目標は**定常状態の実測**で判断する。各ツールのコールドスタートは初回に限って目標を超えるが、これを理由に目標を緩めない

### 設計原則

- **post-checkout / post-merge は検査ではない。** 壊れを止めるのではなく、git が動かさない実体をブランチの記録へ合わせるだけである。落ちる余地を持たせない —— 取り込んでいない作業ツリーでは何もせず、撮影の前提検査が名指しで案内する側に任せる
- **post-commit も検査ではない。** 記録するだけで、何も止めない。**段の境界はそれを越えた側にしか存在しない**ので、コミットという境界をここで刻む（[0081](0081-development-window-as-feedback-unit.ja.md)）。スクリプトが無い checkout —— 剥がした後のテンプレート —— でも成立するよう存在確認を挟み、**常に成功で抜ける**。打刻が失敗して作業が止まる形にしない
- **CI が権威**。hook 通過が示すのは、取り消せないものが見つからなかったことだけで、正しい状態であることではない
- **重複には理由が要る**。hook と CI の両方が走らせる検査は、CI だけでは手遅れになるからそこに在り、どちらも同じコマンドを呼ぶ

## bypass ポリシー

### 通常運用

- **`git commit --no-verify` と `git push --no-verify` は使わない**。人もスキルもスクリプトも同じである。このフラグは、秘密スキャンを含むその段の検査をまとめて飛ばす
- 検査が落ちたら原因を直す。push した秘密は取り消せず、履歴に入った件名は残る

### 例外: 変更の外の理由で落ちた検査

hook の失敗が変更の証拠になるのは、その失敗を**変更が引き起こした**ときだけである。ワークフローの検査はコミット範囲ではなく作業ツリー全体を読むため、次の 2 つはそれに当たらない。

- **別のセッションのファイル**。別のウィンドウが編集中の未コミットファイルが、それを含まない push の検査を落とす
- **ベースブランチが既に落ちている**。ベースで同じターゲットを走らせれば確かめられる

この 2 つでは、落ちた検査だけを `LEFTHOOK_EXCLUDE=<command>` で名指しして飛ばし、原因は別に直す。条件が 3 つ付く。

- **エージェントは自分だけで決めない。** ユーザーに尋ね、エージェントのクラスタでは統括が決める

- **どの検査を飛ばし、なぜ変更の外なのかを、報告と PR に書く**。黙って取った例外は、本物の失敗を飛ばしたのと見分けが付かない
- **`secret-scan` と `commitlint` は決して除外しない**

### 禁止される bypass

- ❌ `--no-verify` や `LEFTHOOK=0` を使うこと、およびそれらを shell alias / git alias / IDE デフォルトに組み込むこと
- ❌ 直したものを commit しないまま push し直すこと。ワークフローの検査は作業ツリーを読むので通り、壊れた commit の方が push される
- ❌ hook が走らせることを理由に、検査を CI から外すこと (CI は権威であり、hook は飛ばせる)
- ❌ `.lefthook.yaml` の commands を一時的にコメントアウトして commit すること

## CI との関係

| 役割 | hook | CI |
| --- | --- | --- |
| 失敗時の挙動 | ローカルで止まる | PR が merge できない |
| 持つもの | push した後では手遅れになるもの | コミットの件名を除くすべての検査 |
| 権威性 | 補助 | 権威 |
| 設定の所在 | `.lefthook.yaml` | `.github/workflows/` |
| skip 可否 | 検査を 1 つ名指しで (例外のみ) | bypass 不可 |

- 両側が持つ検査は、どちらも **同じコマンド** を呼ぶ。ローカル ↔ CI で振る舞いを揃える
- **commitlint に対応する検査は CI に無い**。hook だけが持つ検査はこの 1 つである
- hook が「うざくて誰も使わない」状態では、CI で補えない検査が失われる。本 ADR の速度目標を守ること

## インストールと初期化

```bash
pnpm install                  # devDependency として lefthook が入る
pnpm exec lefthook install    # .git/hooks/ に symlink を配置
```

`postinstall` で `lefthook install` を自動実行する選択肢もあるが、CI ビルド時に不要な hook 配置を避けるため、本リポジトリでは **明示的に `lefthook install` を呼ぶ** 設計とする。README に手順を記載すること。

## 設定の最小構成

**`.lefthook.yaml` が唯一の正**。本 ADR は骨格 (どの段に、どういう関心の command を置くか) だけを定め、各 command が実際に実行するコマンド行は転記しない。転記はコピーがずれる場所を増やすだけで、hook の挙動を知りたい者は必ず `.lefthook.yaml` を読む。

```yaml
commit-msg:
  commands:
    commitlint: ...
pre-push:
  parallel: true
  commands:
    <関心事ごとに 1 command>: ...
```

- 各段の責務と、そこで走らせる検査は上の「hook 段階の責務分担」表が定める
- **1 command = 1 つの関心**。1 つの `run:` に複数の検査をつなげず、command を分けて名前で識別できるようにする (失敗時にどの検査が落ちたか lefthook の出力で分かる)
- pre-push は `parallel: true`。command 間に順序依存を作らない
- **全 command を素で書く**。`mise exec --` での包み込みは [0003](0003-version-manager.ja.md) で全面禁止しており、hook も例外にしない。ツールは activate 済みの PATH から解決する前提とし、`❌ <tool> が PATH にありません` で落ちた場合は hook の書き方ではなく環境を直す (`make install-tools` + activate)

### 改変ルール

具体的な commands の追加・更新は本 ADR の改訂を伴わずに行ってよい (粒度的な調整であり、方針そのものではないため)。ただし以下の改変は **ADR 改訂を要する** :

- 段階責務 (commit-msg / pre-push) の再定義。落ちても後のコミットで直せる検査を足すことを含む
- bypass ポリシーの緩和
- lefthook 以外のツールへの移行
- 速度目標 (commit-msg < 5 秒、pre-push < 5 秒) の引き上げ

## 禁止事項

- ❌ 落ちても後のコミットで直せる検査 (lint / 型チェック / テスト / `pnpm build` / e2e) を hook に入れること（強制: 散文 —— **一部寄せられる**。これらの検査のエントリポイントが `.lefthook.yaml` の `run:` に現れることは綴りで落とせるが規則は無い。ほかの検査が push の後では手遅れかは、検査の意味で決まる）
- ❌ `--no-verify` を使うこと。git alias / shell alias / IDE 設定を通す場合を含む（強制: 散文 —— **一部寄せられる**。スクリプトとスキルに現れる綴りは落とせるが規則は無い。手で打つコマンドと、alias や IDE の設定はユーザーの環境に在り、リポジトリの差分に現れない）
- ❌ hook が走らせる検査を、commitlint を除いて CI 側から外すこと（強制: 散文 —— **一部寄せられる**。`.lefthook.yaml` の各 command が呼ぶエントリポイントがいずれかの workflow の `run:` に在ることは突き合わせで落とせるが規則は無い。そのステップが実際に走るかは `if:` の評価で決まり実行時にしか分からない）
- ❌ `.git/hooks/` 配下に直接 shell script を書き込むこと (lefthook 経由のみ)（強制: 散文 —— **寄せられない**。`.git/hooks/` は追跡外で、書き込みがリポジトリの差分に現れない）
- ❌ hook 設定 (どの段階でどの command を走らせるか) を `.lefthook.yaml` 以外のファイル (script / Makefile 等) に分散させること。`run:` から `pnpm <script>` / `make <target>` のような既存の実行エントリポイントを 1 行で呼ぶのは分散にあたらない (ローカルと CI で同じコマンドを呼ぶための要件でもある)（強制: 散文 —— **一部寄せられる**。`.lefthook.yaml` の `run:` が既存のエントリポイントを 1 行で呼ぶ形であることは YAML を読めば落とせるが規則は無い。呼ばれた script や target が段の選択を抱え込んでいるかは中身の意味で決まる）
- ❌ lefthook 自体のバージョンを caret (`^`) で指定すること ([0004](0004-library-management.ja.md) のコア dev ツール方針に従い exact pin)（強制: 散文 —— **寄せられる**（`package.json` の `lefthook` の値が範囲指定子を持たない完全なバージョンかを見る。規則は無い））

## 補足

- 「hook はあると邪魔、ないと事故」のジレンマを、**CI では手遅れになるものだけを持つ少数の速い hook + 権威ある CI** で解く方針
- lefthook 設定の具体内容 (どの段階でどの command を走らせるか) はリポジトリの肥大化に応じて調整する
- hook の存在は README でユーザー向けに案内する (`pnpm exec lefthook install` の必要性)

## 関連 ADR

- [0002-formatter-linter.md](0002-formatter-linter.ja.md) — `pnpm lint:ci` が直列に回す 3 段と、biome の設定を 1 枚に保つ決定
- [0004-library-management.md](0004-library-management.ja.md) — lefthook を devDependency として exact pin する根拠
- [0054-security-operations.md](0054-security-operations.ja.md) — pre-push で走る秘密スキャンの内容、および脆弱性スキャンを hook に載せない判断
- [0069-git-workflow.md](0069-git-workflow.ja.md) — hook 通過後の commit / PR / リリース運用フロー
- [0072-ci-configuration.md](0072-ci-configuration.ja.md) — ほかのすべての検査を持つ CI 側
