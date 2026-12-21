> **このファイルは [`traceability.md`](traceability.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `traceability.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> エージェントが読むのは `traceability.md` だけです。このファイルは人間が読むための翻訳です。

# トレーサビリティ

**決定が何によって守られているかの一覧。** 集計であって決定ではない —— 各項目の強制手段は
[ADR](adr/README.ja.md) の各決定と、[実装規約](rules.ja.md) の各行と、実装タスクの issue が持つ。
ここはそれを並べ、**「散文のみ」で終わっているものに決着が付いているか**を見る場所である。

**ここに新しい規約を書かない。** 書きたくなったら、それは決定なので所有する文書へ置く
（[0066](adr/0066-decision-enforcement-pairing.ja.md)：集計は決定を持たない）。

## なぜ集計するのか

散文で書いた決定は、誰かが読み直さない限り守られたかどうかが分からない。機械が見ているものと
そうでないものを混ぜて数えると、**全体としてどれだけ守られているかが誰にも見えなくなる**。

区別して数える意味は、散文を減らすことではない。**散文のままでよいものと、寄せ忘れているものを
分ける**ことにある。前者は理由を持ち、後者は仕事が残っている。

## 規約（`docs/rules.md`）

セクション冒頭の `> Rationale: …; enforced via …` は、そのセクションをどの機械が見ているかを述べる。セクション冒頭の手段に
載らない規約だけが、その場で寄せられるかどうかを自分で述べる（[0066](adr/0066-decision-enforcement-pairing.ja.md)）。

**次のセクションは生成している。手で書き換えない。** `pnpm docs:tally` が `docs/rules.md` から書き出し、
`scripts/rules-tally.gate.test.ts` が陳腐化を落とす（[0068](adr/0068-rule-reference-stability.ja.md)）。
手で数えた件数を置かないのは、**後から読む人がそれを検証できない**からである。

<!-- generated: rules-tally -->

**セクションが 21、規約が 256 件。**
うち 18 セクションがセクション冒頭で機械の手段を名乗り、32 件の規約が自分で判定を述べる。

| 判定 | 件数 |
| --- | --- |
| 寄せられない | 26 |
| 一部寄せられる | 2 |
| 寄せられる | 4 |

### 仕事が残っている 6 件

| セクション | 規約 | 判定 |
| --- | --- | --- |
| [Rendering and Caching](rules.ja.md#rendering) | Invalidate only the routes that actually render the data that mutation changed. | 一部寄せられる |
| [Layout and Bands](rules.ja.md#layout) | Do not branch a component's contents on the band (viewport). | 寄せられる |
| [Layout and Bands](rules.ja.md#layout) | Do not branch a screen's skeleton on the container's width (container query). | 寄せられる |
| [Comments and Documentation](rules.ja.md#comments) | Named functions get TSDoc, with tags aligned by the following rules. | 一部寄せられる |
| [Comments and Documentation](rules.ja.md#comments) | The side that survives the sample purge carries the subject's vocabulary neither in names nor in contents. | 寄せられる |
| [Workflow and Agents](rules.ja.md#workflow) | Do not use git operations that discard uncommitted work irrecoverably. | 寄せられる |

<!-- /generated: rules-tally -->

**「寄せられない」と「寄せられる」を混ぜない。** 前者は道が無く、後者は道が在って歩いていない。
混ぜると、やれば済むものが「やれない」に埋もれる。

**寄せ先と、いま着手しない理由は、規約の側が持つ。** ここへコピーすると二重管理になる
（[0066](adr/0066-decision-enforcement-pairing.ja.md)：集計は決定を持たない）。

**集計には残っている作業を示す。** 機械で検査できるようにする変更は、決定を所有する規約側で扱う。

## ADR

ADR の強制手段は、決定と禁止事項を読んで確認する。記載箇所は文書によって異なる（後述「在り処が 4 通りに散っている」）。

**決定の単位は、各 ADR の `## 禁止事項` の箇条 1 行である。** 禁止事項を持たない ADR
（[0059](adr/0059-i18n-strategy.ja.md) / [0060](adr/0060-pwa-strategy.ja.md)。どちらも exclusion）は、
`## 決定` の筆頭の箇条を 1 件と数える。本文の散文から決定を拾い出す数え方は採らない ——
どこまでを 1 つの決定と読むかが数える人によって変わり、同じ件数を誰も再現できない。行の数なら
`## 禁止事項` の箇条を数えれば誰でも同じ母数に着く。**本文にだけ在って禁止事項にコピーされていない決定は
この母数に入らない。**

### 行に添えた判定

禁止事項の行末の判定を確認する。行末に判定がないときは、下記の記載箇所を辿り、対応する規約や検査を確認する。

**採らない決定は強制手段を持たない。** 「Docker を同梱しない」「i18n ライブラリを同梱しない」の
ように、採っていないこと自体が状態であり、それを覆す変更は依存・ファイルの追加として diff に現れ、
ADR の改定を伴う。守る機械を生やしても、落とす対象が無い。**採用した仕組みの中での振る舞いの禁止**
（npm を使わない、レイヤーを跨いで import しない）は否定形で書かれていても採らない決定ではない。

### 強制手段に作業が残っている決定

検査の形を示したうえで「規則は無い」と述べる禁止事項を確認する。散文のうち「寄せられる」「一部寄せられる」の
寄せられる側と、機械が一部を落とす行の残りのうち形が書けるものがここに入る。道が在って歩いていない
状態で、`docs/adr/` の禁止事項を「規則は無い」で探せば並ぶ。**寄せ先と形は行の側が持つ。** ここへ
コピーすると二重管理になる（[0066](adr/0066-decision-enforcement-pairing.ja.md)：集計は決定を持たない）。

### 置き場の逸脱

ADR が自分では述べず、`rules.md` のセクション冒頭が引き受けているもの。[0066](adr/0066-decision-enforcement-pairing.ja.md)
「決定と同じ場所に書く」からは外れるが、**書き戻すと二重管理になる**ため単純に直せばよいもので
もない。

### 在り処が 4 通りに散っている

[0066](adr/0066-decision-enforcement-pairing.ja.md) は様式を文書ごとに委ねている。その結果として、
強制手段は次のいずれかの形で現れる。

| 形 | 例 |
| --- | --- |
| 本文に `強制:` を直書き | [0040](adr/0040-runtime-communication-seam.ja.md)（9 決定すべて。散文の場合も寄せられるかまで書いた唯一の完全な例）、[0032](adr/0032-state-management.ja.md)、[0069](adr/0069-git-workflow.ja.md) |
| `## Enforcement` セクション | [0008](adr/0008-frontend-responsibility.ja.md) |
| どこまで機械が届くかの表 | [0012](adr/0012-app-layer-elements.ja.md) |
| 地の文で「機械強制は〜が持つ」 | [0073](adr/0073-claude-skills-operations.ja.md)、[0052](adr/0052-performance-budget.ja.md) |

**綴り一致では数えられない。** 数え直すときは本文を読むこと。

## 実装タスク（issue）

実装タスクのテンプレートでは強制手段の欄が必須であり、GitHub の Web フォームが欄の有無を検査する。
`gh issue create --body-file` で起票するときは、本文に欄を記載する。

- `.github/workflows/issue-field-lint.yaml` は issue の作成・編集時に本文を検査し、欠けた欄をコメントで報告する。
- `make issue-field-lint` は開いている実装タスクをまとめて検査する。

着手前に開いているタスクを確認する。検査が対象とするのは、それを実行するリポジトリの issue である。

## 機械が届かないと分かっているところ

`app` の element 分割は、行ごとに強制の届き方が違う。表は
[0012](adr/0012-app-layer-elements.ja.md) が持ち、`architecture.ts` の `APP_ELEMENTS` が
**`import` 先の集合として書ける分**を強制する。書けないものが 2 つ残る。

- `server config` と `NEXT_PUBLIC` の公開定数は同じ `config` カーネルに居る
- `route-segment` の `observability` / `config` の限定は「何を import してよいか」ではなく
  「**どう使ってよいか**」である

どちらも実装の不足ではなく、import の可否では表現できない。**受け持つのはレイヤー別のアーキテクチャ監査
`arch-check` で、判定の形は [`src/app/README.md`](../src/app/README.ja.md) と
[`src/config/README.md`](../src/config/README.ja.md) の「監査の観点」が行として持つ。** 監査は決定的な
検査ではなく、緑を返すゲートにはならない。

## この一覧が答えないこと

- **書かれた強制手段が妥当か。** 欄の有無しか見ていない。「テスト」と書いてあってテストが無い、は
  ここでは分からない（[実装規約](rules.ja.md) 側は `doc-reviewer` の accuracy が見る）
- **散文のままでよいという判断が正しいか。** 理由が書かれているかまでを見る
- **規約 1 件を名指しできるか。** 指せるのはセクションまでで、規約の要旨は生成のたびにコピーし直される引用で
  あって識別子ではない（[0068](adr/0068-rule-reference-stability.ja.md)）。指し先を失わないのはセクションの
  アンカーだけで、その実在は `scripts/doc-links.gate.test.ts` が見ている
- **強制手段の形ごとの ADR の決定数。** 母数は禁止事項の行から数えられる。強制手段を分類するには ADR 本文を読む。
