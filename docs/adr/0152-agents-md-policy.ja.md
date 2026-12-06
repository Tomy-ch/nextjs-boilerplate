> **このファイルは [`0152-agents-md-policy.md`](0152-agents-md-policy.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `0152-agents-md-policy.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `0152-agents-md-policy.md` だけです。このファイルは人間が読むための翻訳です。

# AGENTS.md 運用方針

本プロジェクトでは、AI コーディングエージェント (Claude Code / Codex / Copilot / Gemini 等) が参照する **規約集約ファイル** として `AGENTS.md` を repo ルートに 1 本配置する。本 ADR では `AGENTS.md` の位置付け / 構成 / 本文言語 / 更新責務を定義する。

## Status

Accepted

## 採用理由 / 目的

- 複数の AI エージェントが共通して読む規約のサーフェイスを **1 本に集約** し、エージェントごとの設定ファイル (`.claude/` / `.cursor/` / `.gemini/` / `.github/copilot-instructions.md` 等) は AGENTS.md を参照する建付けにする
- 確定済み ADR の本文を AGENTS.md に二重化しない (一次情報は `docs/adr/` 配下)
- 未策定領域に対する暫定運用 (どこまでなら勝手にやってよいか) を明示し、ADR が無い領域でも作業が破綻しないようにする
- 「最初に読むエージェント規約」を辿れるエントリポイントを残す

## ファイル配置と参照関係

```text
.
├── AGENTS.md                          ← 規約本体 (本 ADR の対象)
├── CLAUDE.md                          ← `@AGENTS.md` の 1 行のみ (Claude Code が読む)
└── .github/copilot-instructions.md    ← AGENTS.md を参照する補助
```

- **本体**: `AGENTS.md` (repo ルートに 1 本)
- **CLAUDE.md**: 内容は `@AGENTS.md` の 1 行のみ。Claude Code の機能でシンボリック参照する
- **エージェント固有設定** (`.github/copilot-instructions.md` / `.cursor/` / `.gemini/` 等) は AGENTS.md を参照する補助層と位置付け、規約本体を持たない

エージェント固有設定に規約をコピーする形は採らない。同じ規則を 2 箇所に書くと片方だけが古くなり、ずれた側は「そのエージェントだけが読む規約」として生き残って、ADR と正面から食い違う指示になる。参照に徹する形なら、この種のずれは構造的に起こらない。固有設定に書きたくなった規約は AGENTS.md か ADR へ置く。

## 本文言語

本文は **英語** をデフォルトとする。

ただし以下は **日本語のまま残す**:

- コミット規約のサンプル (件名が日本語であることを示すため)
- PR 確認文言「変更はローカルにコミット済みです。これらの変更をプルリクエストにプッシュしますか？」 (AI エージェントがこの文言で確認することをルール化しているため)
- PR テンプレートのセクション名 (`概要` / `変更内容` / `動作確認方法`、`.github/pull_request_template.md` の実セクションと一致させるため)

**他の文書のセクション名を指す参照は、ファイルパスと同じく逐語で引用する。** 指す先の見出しは英語なので、参照は英語の見出しをそのまま引く —— より良いのはアンカー付きのリンク (`docs/rules.md#<anchor>`) で、リンク検査が解決を確かめる。言い換えたり訳したりしたセクション名では、指す先が引けなくなる。

判定は **その文字列が要求そのものか、要求の例示か** で行う。要求そのもの (上の 3 つ) は訳すと要求でなくなるので日本語のまま置く。**例示は英語でよい** —— 可視出力を日本語にするのは `Language Rules` が既に担っており、例の言語がそれを決めるわけではない。トリガーの例・言ってはならない問いの例・返してよい答えの例は、いずれも形を示しているだけなので英語で書く。

### なぜ本体は英語か

`Language Rules` セクションで定める「AI 生成出力は日本語」は **AI が生成する成果物** (コード / PR / コメント等) に対するルールであり、**人間が編集する authoritative ドキュメント** には適用しない。AI エージェントの training data は英語が中心で、規約自体の理解精度は英語の方が安定する。

### 日本語のミラー

英語で置いた帰結として、**この規約を守らせる側の人間が原文を読めない**状態が生まれる。読めない規約は
守らせられないので、ミラーを `AGENTS.ja.md` として repo ルートに並置する。canonical は `AGENTS.md` で
あり、エージェントが読み込むのはそちらだけである。

- **置き場は兄弟**であり、すべての canonical のミラーと同じである: canonical の文書はすべて英語で、それぞれが日本語のミラーを `<name>.ja.md` として隣に持つ ([0140](0140-documentation-operations.ja.md))
- **追従の向きは canonical が先**である。知識を探すのも判定を当てるのも書き換えるのも `AGENTS.md` に対して行い、ミラーを inline で直さない
- **ペアの見出し構造は `scripts/skill-lint` が 1:1 で検査する**。宣言だけではミラーの遅れを検出できない([0144](0144-decision-enforcement-pairing.ja.md))。訳文が同じことを言っているかは機械では判定できないので、そこは未検査として skill-lint 自身が名指しする

## 構成 (セクション構造)

以下のセクション順序で構成する。各セクションの責務は固定する。

| # | セクション | 責務 |
| --- | --- | --- |
| 1 | 前文（見出しを持たない） | リポジトリの役割を数行で述べ、**規約をここに再掲しないこと**と、どの文書が何を持つかは #3 の表が言うことを宣言する。役割の詳細は [`README.md`](../../README.ja.md) が持ち、コピーを置かない。続けて**全作業に掛かる 3 制約**（決定的な検査が判断より上位 / アーキテクチャと方針は人のゲートを残す / アプリは AI に依存しない）を置く —— どれも個別のセクションの中では述べられない、セクションをまたいで効く前提である |
| 1.5 | Temporary Operating Rules until v1.0.0 | **v1.0.0 未満の期間限定セクション**。Protected Documentation / AI Modification Scope の一時解除を宣言する。v1.0.0 到達時にセクションごと削除し、戻す先の形と手順は下記「Protected Documentation の機械強制」が持つ([0140](0140-documentation-operations.ja.md) が ADR を immutable へ移す部分と対。切替は 0140 が ADR を immutable へ移すのと同じ `release/v1.0.0` の変更で行う) |
| 2 | Instruction Priority | 指示の優先度 (後述) |
| 3 | Canonical Documentation | 「何が要るか → どこを読むか」の経路表。**ADR の一覧を持たない** —— 全件は [`docs/adr/README.md`](README.ja.md) が 1 行要約つきで持ち、二重管理にすると片方が黙って古くなる。canonical がサフィックス無しのパスであること（`*.ja.md` を読まない）も同じセクションが述べる |
| 4 | Task Execution Protocol | 着手前に踏む順。**触る先を所有する `README.md` を先に読む**ことと、インデックスから決定を引くこと、既存実装の確認、契約を生成物より先に動かすこと、**所有スキルがある操作を手で組み直さないこと** |
| 5 | Review Phase Protocol | 「レビューして」が指す 2 つの subject (`impl-review` / `test-review`) と、実行可否を見積もり付きで問う責務。コメントは `settle-comments` が実装の最後に決着させるので subject ではない。**#4 の直後に置く** —— 着手前の手順と対になる「終えたあとの手順」であり、離すと作業の流れから切れる |
| 6 | Forbidden Shortcuts | **禁止事項を列挙しない**ことを宣言するセクション。機械で決まるものはゲートが、残りはレイヤー README と `rules.md` が持つと述べ、「ここに書かれていないことは規則でない」の推論を塞ぐ |
| 7 | Where You May Stop | 決定をユーザーへ返してよい場所の**閉じた一覧**と、判断を要さず作業を止める trip wire。**個々の停止点の本体を AGENTS.md 内に置かない** —— 表の行が指す先は必ず AGENTS.md の外にある文書で、内側を指す行があると一覧の閉じ方が壊れる |
| 8 | AI Modification Scope | 編集可 / 編集禁止 / エージェント設定保護 / Skill 実行時 Exception |
| 9 | Installing Things | あらゆる `install` の口に掛かる規律（自発的に入れない / 求められたときだけ / 先に既存の構成を見る）。依存の追加は別問題で [0004](0004-library-management.ja.md) が持つ |
| 10 | Recommended Commands | pnpm / make のうち、`package.json` と `.makefiles/README.md` から導けないものだけ。**文脈量だけを変える道具（`rtk` / `graphify`）の使い方の規律**も同じセクションが持つ —— 費用と除外は [`.claude/README.md`](../../.claude/README.ja.md) だが、毎ターン効く規律は常時載る側に無いと縛れない |
| 11 | Git Rules | 0150 の要点抜粋。**機械が塞いでいるもの（`deny` の force push / rebase / amend）と、他文書が持つ手順は再掲しない** —— 残すのは散文しか止められないもの（base 解決の罠、amend 後の確認文面）だけである |
| 12 | Language Rules (+ `### Output Language` / `### Response Discipline` サブセクション) | **言語に関する規則を 1 セクションが持つ。** 内部処理は英語可・可視出力は日本語・ユーザーが英語を指示したときは英語、の 3 つは同じ規則の 3 つの面であり、セクションを分けると同じことを 3 回書くことになる。応答の規律（結論先出し / 読んでいない事実を書かない / 決定的な検査はフィルター越しに報告しない）も同じセクションが持つ —— 対象がどちらも「書き戻すもの」で、別のセクションにすると片方だけを読んだ状態が作れる |
| 12.5 | Purity Sweep | **boilerplate 限定セクション**。全ファイルを 1 度ずつ通す純化パス(純粋性 / 設計判断の蒸留 / 所有文書への還元)の規則と、台帳・照会フックの在り処を述べる。本文を `boilerplate-only:begin` / `end` で囲む。削除の契機は台帳の完了で、条件と同時に消す対象は [`.agents/README.md`](../../.agents/README.ja.md) が持つ <!-- boilerplate-only:line --> |
| 13 | Protected Documentation | 直接編集禁止ファイルの宣言 |

**セクションは「そのセクションを読まなかった読み手が違う操作をするか」で立てる。** 同じ規則の別の面はセクションにせず、1 セクションの中に置く。#12 がその判定を通らなかった例で、内部処理・出力言語・英語指示の 3 つが別のセクションに割れていた。

**道具が実在することは、その道具について書く理由にならない。** かつて在った `Code Style` セクションは、biome と ESLint という**動いている機構**の使い方と禁止事項を並べていたが、禁止事項は [0002](0002-formatter-linter.ja.md) の逐語のコピーであり、実行手順は `package.json` と [`README.md`](../../README.ja.md) に在り、「コミット前に回せ」は `Recommended Commands` の「ゲートを先回りして回さない」と正面から食い違っていた。**機械が落とすものを AGENTS.md が繰り返さない**のは #6 が宣言していることでもある。残したのは 1 点だけ —— 「`pnpm lint` が緑でも `lint:ci` は落ちうる」という、読まないと違う操作をする事実であり、置き場は #10 の pnpm の項である。

セクションの追加・順序変更は ADR 改訂を要する。#3 の表に行を足す（新しいインデックスが生まれたとき）のは軽微編集とし、ADR 改訂は不要。**ADR を 1 本足しても #3 は動かない** —— 足す先は [`docs/adr/README.md`](README.ja.md) の一覧である。

**小数番号は「いずれ削除されるセクション」のマーカー**である。削除しても 1〜13 の恒久セクションの番号が動かないことを保証する。削除の契機はセクションごとに異なるので上の表に書き、削除時はセクションごと消して表の該当行も消す。削除されるセクションは本表に明示されたものだけを認める。

<!-- boilerplate-only:begin -->
### boilerplate 限定の記述

**この template を配る側にしか意味を持たない記述は、1 本の文書へ集めて丸ごと消す。** 置き場は
[`docs/get-started/boilerplate-only-conventions.md`](../get-started/boilerplate-only-conventions.ja.md)
で、剥がし（`make setup-remove-boilerplate-only`）がファイルごと削除する。

**集めるのは、囲みを散らすと壊れるのが囲みの外だからである。** セクションの途中を切り抜く形にすると、消える
のは区間で、壊れるのはその両側の文になる。マーカーの近くを触るたびに、気づかれないまま壊す機会が
増える。1 本へ集めれば、**残る文書はそもそも前提を含まない**ので、切ったあとに直す対象が無い。

**残る側に置いてよいのは指し先だけ**で、`boilerplate-only:line` を持つ自己完結した 1 行にする。行
ごと消えるので、前後の文に手が掛からない。**セクションの本文を囲んで残す形は採らない。**

**ミラーのある文書では、指し先の行を両側が同じ位置に持つ。** 片側だけが剥がれると、複製された
リポジトリで英語と日本語が違うことを言う。

マーカーの形は `sample` 族と同一で、`boilerplate-only:begin` / `:end` / `:line` /
`:replace-begin` / `:replace-with` / `:replace-end` を持つ。機構は `scripts/setup/lib/markers.ts`
が共有する。

**族を分けてあるのは、消える契機が違うためである。** サンプルは題材を使うかで選べる任意の破棄だが、
boilerplate 限定の記述はテンプレートから作った時点で前提が失効するので選択の余地が無い —— 残せば
自分に効かない規則に従うことになる。同じ族にすると、サンプルを残す側が両方を残す。剥がしの道具
そのものも、この理由から破棄の道具とは独立に自消滅する。

**剥がしが壊れていないことは CI が恒常的に検証する。** 剥がしは一度きりで自分ごと消える道具なので、
対の無いマーカーも、古くなった台帳の項目も、誰かが実際に剥がすまで誰にも見えない。台帳の隣のユニット
テストは剥がしを実行しないため、剥がしたあとのツリーは見られない。よって CI が使い捨てのチェックアウトで
剥がしを実行し、残ったツリーが全ゲートを通ることを PR ごとに確かめる (job の分割は
[0153](0153-ci-configuration.ja.md))。
<!-- boilerplate-only:end -->

## Instruction Priority

AI エージェントは以下の優先度で指示に従う。矛盾時は上位を優先する。

1. **AGENTS.md** — 本ファイル
2. **`docs/adr/*.md`** — 確定済み ADR
3. **`.github/copilot-instructions.md`** 等のエージェント固有設定
4. ユーザー指示

**未策定領域の追跡先（issue トラッカー）は段にしない。** issue は着地した瞬間に閉じる単位であり、閉じるものを恒常の優先順位に載せても、その段は常に空か古いかのどちらかである。未決の領域で優先されるのは「決めない」という振る舞いのほうで、それは下記「未策定領域の扱い」が `docs/rules.md` へ置いている。

強制: 散文。**寄せられない** —— 指示どうしの矛盾は意味で決まり、どちらの指示が効いたかは綴りに現れない。

## 未策定領域の扱い

ADR 化されていない決定領域の一覧を AGENTS.md は持たない。追跡先は issue トラッカー —— **閉じることのできる単位**である。AGENTS.md や ADR に一覧をコピーすれば、1 つ着地した瞬間に陳腐化する二重管理になる([`docs/project/roadmap.md`](../project/roadmap.ja.md) が作業項目を持たないのと同じ理由)。**踏み込んだときの振る舞いは AGENTS.md が持たない。** 「導出できない領域で規約・パターン・ライブラリを持ち込まない / 暫定実装は着手前に明示する」は日常強制される rule であり、置き場は [`docs/rules.md`](../rules.ja.md#workflow) である([0140](0140-documentation-operations.ja.md))。AGENTS.md 側は `Where You May Stop` の停止点表から 1 行で指すだけにする —— セクションを立てると、停止点の一覧が自分の内側を指すことになり、閉じた一覧である意味が消える。

ADR が策定されたら、[`docs/adr/README.md`](README.ja.md) の一覧へ追加する。AGENTS.md は触らない。

## Next.js が管理するブロック

`next dev` は、`AGENTS.md` のうち `<!-- BEGIN:nextjs-agent-rules -->` から
`<!-- END:nextjs-agent-rules -->` までの範囲を自分のものとして扱う。`agentRules` が有効ならその範囲を
書き換え、[`next.config.ts`](../../next.config.ts) の `agentRules: false` ならその範囲を取り除き、ほかに
何も残らなければファイルごと消す。

**だから本文はどのマーカーの外にも置き、`agentRules` は `false` のままにする。** 有効にすると、誰も
書いていない生成の指示が規約のファイルへ入る。そしてマーカーの内側に置いた規約は、設定の値に
かかわらず次の `next dev` で消える。

## 更新責務

- AGENTS.md は `Protected Documentation` に列挙され、AI エージェントは直接編集しない。変更案を提示してユーザー承認を得てから編集する(**v1.0.0 未満の間はこの都度承認を解除する** — 下記「Protected Documentation の機械強制」の「いまの形」/ [0140](0140-documentation-operations.ja.md))
- 本 ADR (0152) と AGENTS.md は **構成上の対応関係** を持つ。本 ADR を改訂する場合は AGENTS.md 側も同じ PR で揃える
- `Canonical Documentation` 表へのインデックスの追加は軽微編集として扱う

## Protected Documentation の機械強制 —— 編集許可の最終形

`Protected Documentation` の宣言は散文であり、宣言だけでは担保にならない([0144](0144-decision-enforcement-pairing.ja.md))。機械強制は Claude Code の `.claude/settings.json` の `permissions` が担う。**`settings.json` は JSON で注釈を持てない**ため、そこに在る値が何を意図した形なのか、いまの形が最終形とどう違うのかは本 ADR が持つ。

### 最終形(v1.0.0 から)

`permissions.deny` が次の 4 エントリを持ち、`permissions.ask` はこれらを持たない。`Edit(...)` のルールはファイルを書き換える組み込みツールすべて(`Write` を含む)に掛かるので、`Write(...)` のエントリは書かない —— Claude Code はそれを一致しないルールとして警告する。

| エントリ | 守るもの |
| --- | --- |
| `Edit(AGENTS.md)` | 規約本体 |
| `Edit(LICENSE)` | ライセンス([0142](0142-license.ja.md)) |
| `Edit(.claude/settings.json)` | 権限境界そのもの。エージェントが自分の deny を外せる形にしない |
| `Edit(docs/adr/*-*.md)` | Accepted ADR 本文(immutable — [0140](0140-documentation-operations.ja.md))。`*-*` は番号付きの ADR にだけ掛かり、`docs/adr/README.md` には掛からない |

**`ask` ではなく `deny` にする理由。** `ask` は編集のたびに承認を求める形で、承認する側が内容を読まずに通した 1 回で保護が破れる。Protected Documentation の保護の中身は「人が変更案を読んで判断する」ことなので、経路をエージェントの提案 → 人の編集に限り、エージェントの編集そのものを塞ぐ。`deny` には承認疲れで通る経路が無い。

### いまの形(v1.0.0 未満)と、そうしている理由

- `AGENTS.md` / `LICENSE` / `.claude/settings.json` の 3 エントリは `permissions.ask` に置く。承認は残し、hard block はしない
- Accepted ADR 本文はエントリを持たない

v1.0.0 未満の ADR は living document で、本文を直接上書きする([0140](0140-documentation-operations.ja.md))。この期間の作業の大半は ADR 本文の書き換えそのものなので、ADR に `ask` を置くと承認が常時鳴り、承認する側が内容を読まずに通す習慣を作る —— `deny` を選ぶ理由と正反対の状態である。鳴らないほうが、鳴り続けて無視されるより保護として正しい。AGENTS.md / LICENSE / settings.json は編集の頻度が低く、`ask` が「読んで判断する」機会として機能するので残す。

### v1.0.0 での復元手順

1. `.claude/settings.json` で上の 3 エントリを `permissions.ask` から `permissions.deny` へ移し、`Edit(docs/adr/*-*.md)` を `permissions.deny` に足す
2. `AGENTS.md` の `Temporary Operating Rules until v1.0.0` セクションを削除し、`AI Modification Scope` / `Protected Documentation` に付いている「v1.0.0 未満は解除」の但し書きを消す
3. 本 ADR のセクション構成表から #1.5 の行、「更新責務」の v1.0.0 未満の但し書き、上記「いまの形」の小節を消す

[0140](0140-documentation-operations.ja.md) の immutable 切替と同じ変更で行う。片方だけ切り替えると、上書きしてよい文書が `deny` で塞がれるか、immutable な文書がエージェントに開いたままになる。

### 強制手段と、届かない範囲

- **`permissions.deny` は Claude Code にしか効かない。** Codex にはプロジェクトのコマンド接頭辞に対する実行ポリシーがあるが、このリポジトリにはまだ Codex のルールを設定していない。このポリシーは Claude の `Edit(...)` によるパスのルールを代替できず、コマンドの効果が意味上の境界に違反するかも判定できない。Codex のルールを追加するまでは、これらの操作に対するリポジトリ単位の保護は `AGENTS.md` だけである。散文 — **一部を機械化できる**: コマンドの表記は Codex のルールで拒否できるが、パスへの効果と意味上の制約には別の仕組みか人間の判断が必要
- **`Edit` の `deny` は `Bash` 経由の書き換え(`sed` / heredoc)に届かない。** 塞ぐには Bash の引数の中にパスを見る `deny` が要るが、パスが引数のどこに現れるかは決まらず、前方一致の宣言では書けない。寄せられない
- **`settings.json` が本 ADR の最終形と一致していること**は、上の表と JSON を突き合わせる検査として書ける。未実装

## 禁止事項

- ❌ AGENTS.md と並列に同等の規約ファイル (CLAUDE-RULES.md / GENERAL-RULES.md 等) を追加すること (規約は AGENTS.md 1 本)（強制: 持たない —— 採らない決定。規約ファイルが AGENTS.md 1 本であること自体が状態で、並ぶファイルを置けば追加として差分に現れる）
- ❌ 確定済み ADR の本文を AGENTS.md に転載 / 二重化すること (要旨表に留める)（強制: 散文 —— **寄せられない**。転載は言い換えや圧縮を伴いうるので字面が一致するとは限らず、要旨と転載の境目は意味で決まる）
- ❌ AGENTS.md のセクション順序を独自判断で変えること（強制: 散文 —— **寄せられる**（AGENTS.md の `##` 見出しの並びを本 ADR のセクション構成表の順と突き合わせる。規則は無い））
- ❌ `AGENTS.md` の本文のどこかを `BEGIN:nextjs-agent-rules` / `END:nextjs-agent-rules` で包むこと（強制: 散文 —— **寄せられる**（`AGENTS.md` にどちらのマーカーも無いことを見る。規則は無い））
- ❌ エージェント固有設定 (`.github/copilot-instructions.md` 等) に AGENTS.md と矛盾するルールを書くこと（強制: 散文 —— **寄せられない**。2 つの規則が矛盾するかは文の意味で決まる）

## 補足

- `CLAUDE.md` の `@AGENTS.md` 形式は Claude Code が提供する機能。他エージェントは AGENTS.md を直接読む
- エージェント固有設定と AGENTS.md の内容がずれた場合は AGENTS.md を SSOT とし、固有設定側を AGENTS.md への参照に縮約する

## 関連 ADR

- [0002-formatter-linter.md](0002-formatter-linter.ja.md) — biome / ESLint の分担と禁止事項。**AGENTS.md はコピーを持たない**（#10 が「`pnpm lint` と `lint:ci` の違い」だけを持つ）
- [0004-library-management.md](0004-library-management.ja.md) — `Recommended Commands` セクションが参照する pnpm exact pin ルール
- [0140-documentation-operations.md](0140-documentation-operations.ja.md) — ADR の living / immutable 切替(編集許可の復元と同じ変更で行う)
- [0142-license.md](0142-license.ja.md) — `LICENSE`(Protected Documentation の 1 つ)
- [0144-decision-enforcement-pairing.md](0144-decision-enforcement-pairing.ja.md) — 宣言だけでは担保にならない(編集許可を `deny` で持つ理由)
- [0150-git-workflow.md](0150-git-workflow.ja.md) — `Git Rules` セクションが参照する Git 運用方針
- [0151-git-hooks.md](0151-git-hooks.ja.md) — `Recommended Commands` セクションが参照する hook 方針
- [0154-claude-skills-operations.md](0154-claude-skills-operations.ja.md) — Skill 実行時 Exception で参照する運用系スキル方針
- [0155-claude-skills-development.md](0155-claude-skills-development.ja.md) — Skill 実行時 Exception で参照する開発系スキル方針
