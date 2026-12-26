> **このファイルは [`local.md`](local.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `local.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `local.md` だけです。このファイルは人間が読むための翻訳です。

# このリポジトリに固有のもの（クラスタ）

クラスタの 3 つのスキルと共通の references は、セクションの名前でここを指す。足すものの無いセクションには `無し` と書く。
規則そのものは、それを所有する文書に残る。このファイルは、どの命令・パス・文書がここでの各役割に当たるかだけを述べる。

## 名前

| 何 | ここでは |
| --- | --- |
| ウィンドウの名前に使う略称 | リポジトリ自身の名前を短くしたもの。活きているウィンドウが既に使っているものに揃え、無ければ所有者に訊く |
| 活きたリリース線を返す命令 | `make -s base-branch`。`node_modules` を通して動くので、先に依存を入れる。GitHub のデフォルトのブランチと手元の `origin/HEAD` は遅れていることがある |
| 保護ブランチのパターン | `.github/settings/rulesets/` |
| ruleset | 同じディレクトリの、保護ブランチごとの宣言。最新の base を含むブランチを求め、レビューのスレッドはすべて解決を求め、push は承認を取り消す。実際の ruleset は違うことがあるので、セッションの最初の merge の前に `gh api "repos/{owner}/{repo}/rules/branches/<line>"` で読む。承認のレビューを求めるなら、所有者が手配する |
| commit メッセージの検査 | `commitlint.config.ts` |

## AGENTS.md のセクション

| 共通のファイルでの名前 | ここでは |
| --- | --- |
| *手を止めてよい場所* | *Where You May Stop* |
| *停止点* | *The stopping points* |
| *トリップワイヤ* | *The trip wires* |
| *それ以外* | *Everywhere else* |
| *何を推奨するか* | `docs/rules.md` の *Workflow and Agents* のセクション |
| *レビューの段取り* | *Review Phase Protocol* |
| *レビューへの応答は、それ自体が未レビューである* | *The response to a review is itself unreviewed* |
| *使うコマンド* | *Recommended Commands* |
| *Git 規約* | *Git Rules* |
| *言語* | *Language Rules* |
| *保護された文書* | *Protected Documentation* と *Agent configuration file protection* |

## 作業場所

- 場所は宣言していない。`git worktree list` が示す、既に使われている場所を勧め、クラスタごとに 1 回所有者に訊く。
- 新しい worktree では、統括自身のものも含めて `pnpm install --frozen-lockfile` を走らせる。`node_modules` は共有されない。
- **ポート。** worker ごとに別の範囲を、台帳と最初の指示で渡す。明示のポートを取るものは `AGENTS.md` の *Working in a git worktree* が挙げる。
  渡す前に、空いていることを `lsof -nP -iTCP:<port> -sTCP:LISTEN` で確かめる。
- worktree を外す（`/cluster-bootstrap` §4 の手順 4）。一覧を所有者に示し、答えを待つ。外すのは、答えが名前を挙げた
  worktree だけである。一覧が変わったら訊き直す。手元のブランチは残す。

  ```sh
  git -C <worktree> status --short --ignored
  gh pr view <PR> --json state,headRefOid
  git -C <worktree> fetch origin "pull/<PR>/head"
  git -C <worktree> merge-base --is-ancestor HEAD <headRefOid> && echo contained
  git worktree remove "<worktree>"
  ```

  - 外すのは、PR が merge 済みで、出力が `contained` のときだけである。PR の無いブランチでは、
    `git -C <worktree> log --oneline "origin/<line>..HEAD"` が空でなければならない。
  - 「containing submodules」と拒まれるのは、`baseline/images` が初期化されているからで、通るのは `--force` だけである。下の 3 つの命令が
    何も出さないことを見てから、その worktree を名指しして、`--force` の承認を所有者に求める。

    ```sh
    git -C <worktree>/baseline/images status --short
    git -C <worktree>/baseline/images log --oneline HEAD --branches --not --remotes
    git -C <worktree>/baseline/images stash list
    ```

## 検査と負荷

- **検査は、`/cluster-worker` §6 のとおり CI の計算資源で走らせる。下の行が §6 より厳しい所では、下の行に従う。**
  worker は全員がこの 1 台を共有するので、1 つのウィンドウでは軽い検査も worker の数だけ掛け算になる。
- make のターゲットは `make ai-<target>` で呼ぶ。答えを出力するものとして `AGENTS.md` が挙げるものを除く。失敗したら、最後の行が名指すログを読む。
- **手元で lint、型検査、テストを走らせない。** 例外は `/test-review` Step 5 の、足したケースが落ちることを示す実行だけである。
  CI では代わりができないからである。残りの持ち主は CI である
  （`docs/playbook.md` の *Do not pre-run the gates*）。CI に任せたものを PR に書く。
- **commit も push も、必ず hook を通す。** 統括が worker のブランチを push するときも同じで、HEAD がそのコミットである worktree から push する。
  hook が持つのは、push した後では手遅れになるものだけである（ADR 0070）。hook が持つ秘密のスキャンは `make ai-secret-scan` の 1 つである。
  共有のファイルが何と書いていても、ここの `/commit` は `--no-verify` を付けない。
- `/impl-review` Step 4-1 のビルドは、同じ head の CI の結果を読む。手元でビルドするのは、Step 4-2 か、`/impl-issue` Step 8 のランタイム検証が
  リクエストを送るサーバーを起動するときだけである。その Step 8 が示すとおり、`APP_ENV=local` でビルドして起動する。
  それでも届かない経路は、理由を添えて、到達できなかったものとして報告する。変更の欠陥が確かめられたことにはしない。
- 重い検査は `pnpm build`、`make ai-e2e`、`make ai-vrt`、`make ai-lighthouse` である。`make load-status` が機械の負荷を示す。
- 取り消された sibling の run の規則: 無し。ここでは、題や本文を編集しても検査は始まらない。
- 宣言された必須の検査は `.github/settings/rulesets/` にある。
- `python3` はここではピン留めしていない。`/usr/bin/python3` を使う。
- SonarQube などのスキャナーは、検査が通っていても、所見をレビューのスレッドやコメントに残す。開いたままのスレッドは
  merge を止める。

## 直列の資源

一度に 1 つのウィンドウだけが変えてよいもの。衝突せずに merge できても、古いままになりうる。統括は持ち主と次の番を台帳に書き、次の番は始める前にリリース線を取り込む。

- `/resolve-merge` の表のうち、生成物・lockfile・ベースライン・追記だけの表の各クラスが挙げるもの
- `baseline/images` のポインタ: 両側で撮り直した画像は、最初の merge の後にもう一度撮り直す

## 常設の答えに足す行

`.claude/skills/cluster-bootstrap/references/stricter-rules.md` の次の規則を有効にする。理由は ADR 0073 の *Answers collected in another session* が持つ。

| 有効にした規則 | このリポジトリが足すもの |
| --- | --- |
| *公開* | 依頼と公開が共通の形のほかに持つものは、`/submit-pr` の *When another window publishes* にある。この規則は、統括が issue にすること、つまり起票、コメント、close、reopen、編集、ラベル、移動、移管も覆う。`/impl-issue` の着手と引き継ぎのコメントは worker のままである |
| *merge* | 所有者に示す一覧に、閉じる issue と、列に要るラベルも書く。`.claude/skills/cluster-lead/references/local-merge.md` を見る |
| *レビューの選択* | 無し |
| *計画* | 統括が承認してよいのは、`/impl-issue` の「所有者へ上げる条件」のどれにも当たらない計画である。承認が届いたら、worker が同じ一覧をもう一度照らす |
| *委任* | `委任` の欄の文は下にある。担当ごとに終わる。引き継ぎのコメント 1 回の許可はこれと別で、そのコメントを投稿するか、担当が取り上げられるまで続く。`merge 済` からコメントまでの間に書く /compact の文には `委任: #<issue> への引き継ぎのコメント 1 回だけ` と書く |
| *答えの無い問い* | 無し |
| *済んでいた issue を閉じること* | 無し |

```text
この統括が「所有者の回答（日付）」として伝える私の答えに従ってよい（push、PR の作成と更新、merge、次に書くもの以外の投稿を除く）。担当する issue への着手と引き継ぎのコメントは、この窓が 1 回ずつ投稿してよい。引き継ぎは merge の後でよい。impl-issue の「所有者へ上げる条件」に当たらない計画は、統括の承認で着手してよい。この委任は 1 つの担当で終わる。
```

| スキルと段 | 問い | クラスタでの扱い |
| --- | --- | --- |
| `/impl-issue` のモードの確認 | モード | 所有者のまま。担当ごとに、最初の指示の前に訊く。スコープは `pr` |
| `/impl-issue` のランタイム検証 | 失敗した経路 | 所有者のまま |
| `/commit` の事前の確認 | いまのブランチの PR が merge 済み | 所有者のまま |
| `/commit` の各 commit の実行 | 失敗からの戻し方 | 所有者のまま |
| `/settle-comments` の判定 | まとまりごとの適用 | 所有者のまま。`--apply` は渡さない。必須の TSDoc が書かれずに残るからである。所有者が承認したまとまりは、著述も含めてすべて適用する |
| `/submit-pr` の PR と base の検出 | 新しい PR の base | 所有者のまま |
| `/submit-pr` の PR の後のレビュー | レビューの提案 | 所有者のまま |
| 手順が `AskUserQuestion` を呼ぶすべてのスキル。`/manage-skill`、`/canonicalize-doc`、`/tools-upgrade`、`/node-upgrade` を含む | スキルが訊く問いのすべて | この表の行が答えるものを除き、所有者のまま。`/cluster-bootstrap` §2 の行が答えになるのは、この表により厳しい行が無く、そのスキル自身がそうした答えを受け入れ、常設の答えなら最初の指示が所有者の言葉を引いているときだけである。所有者は統括のウィンドウで答える。worker は問いを開かない。問い、選択肢の全部とその説明、推奨と理由、待つ作業を統括へ送り、残りを続ける。統括は、選択肢を 1 つも省かずにすべて所有者へ見せる。4 つを超えるときは、先に全部を並べて見せる。それでも所有者が選ぶのは 1 つで、複数選択の問いならいくつでもよい。自由な値は文字で訊く。worker は、問い全体の答えが 1 つに決まってから始める |
| 新しい依存、ユーザーに見える要素の削除、他のリポジトリへの素のリンク | 承認 | 同じ。生じるたびに 1 件ずつ訊く |
| 画面の表示に影響する変更。配置、見た目、文言、共有の部品 | 見た目がよいか | テストを書く前に、書くテストが無ければ commit の前に、所有者が見て、よいと答える。答えるまで、どちらも始めない。その後に見た目か文言が変わったら、変わった所への答えは無効になる。もう一度見せ、そこに触れるテストと commit は新しい答えを待つ。worker は自分の worktree から、ほかのウィンドウが使っていないポートで Storybook を起動し（ポートが固定の `pnpm storybook` の代わりに、`APP_ENV=local` を付けた `pnpm exec storybook dev -p <port>`。`/new-feature` の Step 4 でも同じ）、影響する story をすべて自分で開いてから、story ごとの URL、それぞれで変わった点、変わらないはずの所を統括へ送る。story に出ない変更は先に story を作り、作れないときは動かしている画面の URL を送る。統括は、URL が開けることを確かめてから見せる。所有者が答えるまでサーバを止めない。差分、テスト、ベースラインの比較は代わりにならない |
| ベースライン画像 | `baseline-approve` | 所有者がピクセルを見てラベルを付ける。ほかの誰も付けない |
| どのスキルでも、スキルが無くても | `AGENTS.md` の *AI Modification Scope* の外にあり、承認済みの計画もスキルが宣言した範囲も覆わないファイル | 所有者のまま |
| どの操作でも | どちらかのウィンドウで拒否または遮断された | 所有者へ返す。もう一方のウィンドウが代わりに行わない |

worker のウィンドウで答えるのは、そのウィンドウ自身の許可の確認だけである（`/cluster-worker` §4）。

## レビュー

- ここのレビューのスキルは `--codex-model` を受け取らないので、渡さない。モデルと effort は、統括が伝える所有者の答えに従う。共通のファイルが Codex について述べる
  ほかのことは、そのまま当たる。
- Codex は、変更を担当する worker が、所有者がレビューを選んだ後に、一度に 1 本ずつ走らせる。先に commit し、その SHA を `git archive` で、worktree の外の空の
  ディレクトリに展開する。Codex には、そのツリー、差分、レビューのスキルのレンズの定義の全文を渡す。送る前に、入力と、まだ `origin` に無い commit の全部を
  スキャンし、秘密の値が無いことを確かめる。差分に無くても、ツリーには入っているからである:
  `gitleaks git --no-banner --log-opts="HEAD --not --remotes=origin" .`
  それから worktree で `codex exec` を走らせ、モデルと effort を明示し、`--sandbox read-only`、`--skip-git-repo-check`、`-C <そのツリー>`、
  `-o tmp/codex/<名前>.md` を付ける。結果と一緒に SHA、モデル、effort を記録する。Codex が動かないときは統括に知らせ、別のモデルのレビューを Codex のものとして記録しない。
- 変更を `高` にする境界は、`/impl-issue` Step 8 のリクエスト時のシーム、認証、必須の検査が決めるものである。
- テストの方針は `docs/testing-conventions.md` である。
- `/impl-review` は `--no-comment` で走らせる。所有者が指摘を PR に載せたいときは、統括が
  `.claude/skills/cluster-lead/references/local-merge.md` のとおりに投稿する。
- `/manage-skill` が持つ検査は、その Step 6 にある。lint なので CI に任せる。

## 重ねた木で走らせる検査

無し。最新の base を含むブランチが必須なので、CI がそれぞれの PR を、実際に入る木で検査する。

## merge の報告に足す行

次の行を必ず足す。

```text
実行の記録: <PR に記載 | 該当無し（/impl-issue を使わない担当だけ）>
実行時の確認: <確かめた経路 | 対象外の理由 | 到達できない経路>
ベースライン画像: <動いていない | 動いた、baseline-approve <済み | 待ち>>
文書への回収: <書いた先 | 無し>
```

## 片付けに足す段

- このウィンドウが起動したサーバーをすべて止める。忘れたものは `/repo-ops` §9 で見つける。
- `make ai-review-clean` は、この worktree から作ったレビュー用の worktree を消す。
- `make ai-dev-tools-network-clean` は、この worktree の docker のネットワークを消す。`node_modules` が要る。
- docker のイメージは残す。digest で取得したもので、すべての worktree が共有する。`docker-compose.dev-tools.yml` は名前付きの volume を作らない。

## merge の後の打刻

```sh
.agents/closed-loop/marks.sh mergedAt 2>/dev/null || true
```

PR ごとに 1 回、その PR を開いたウィンドウで打つ。PR を開いた後にクリアされたか入れ替わったウィンドウは、打刻しない。

## 所有者の手作業

- `baseline-approve` を付けることと、GitHub での承認のレビュー。
- タグ、リリース、昇格（ADR 0069）と、リポジトリの設定の適用。
- `AGENTS.md`、ADR、`.claude/settings.json` の編集。`tmp/` の下にパッチを用意し、`git apply --check` で確かめ、
  所有者には走らせる短い 1 行を渡す。

## 昇格

- 昇格、タグ、リリースは所有者のものである。統括は要るものを用意し、どれも走らせない。
- 所有者がリリースを始めてから、済んだと言うまで、その線へは何も merge しない。実行中かどうかは、所有者の言葉だけで判断する。
- PR を別の線へ移した後は、必須の検査がすべて緑になってから `merge 可` を送り直す。
- 新しい線が切られたとき、開いている PR のどれを移すかは、PR ごとに所有者が決める。移し方は
  `.claude/skills/cluster-lead/references/local-merge.md` にある。

## 環境

無し

## 作り直すファイル

各クラスの作り直し方は `/resolve-merge` の表が述べる。リリース線は `make base-merge` で取り込む。

## 公開の文面で探す語

| 禁じるもの | 探すパターン | 当てる所 | 除くもの | 理由 |
| --- | --- | --- | --- | --- |
| 統括を指す役割の語 | `統括` | PR・issue・commit の文面、足した行 | クラスタのスキル、それを指すスキル、それらの PR | リポジトリの読み手には何のことか分からない |
| worker の名前 | `worker[0-9]` | PR・issue・commit の文面、足した行 | 同じ | 同じ。番号の無い語は service worker も指すので、探さない |

## 固有のファイル

| ファイル | 中身 |
| --- | --- |
| `.claude/skills/cluster-lead/references/local-merge.md` | 統括が merge の列に足すもの: 確かめ、更新のラベル、付け替え |
| `.claude/skills/cluster-worker/references/local-checks.md` | worker が PR から `merge 可` の報告までに行うこと |
