> **このファイルは [`SKILL.md`](SKILL.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `SKILL.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> スキルとして読み込まれるのは `SKILL.md` だけです。このファイルは人間が読むための翻訳です。

# Design Export

1. ADR 0055 とデザインシステムの担当文書を読み、渡し先と全体・指定コンポーネントの範囲を決める。渡し先が未定なら bundle の作成で止める。
2. `pnpm build-storybook` の後に `pnpm design:bundle` を実行し、`tmp/design-bundle/` に `catalog.md`、`tokens.css`、`r/*.json` があることを確認する。派生物の bundle は commit しない。
3. ファイルを読む assistant には `catalog.md` を先に渡し、視覚 token が必要なら `tokens.css`、関連する registry item だけを加える。その出力はデザイン提案と明示する。Figma には利用可能な Figma plugin skill を使って変数とコンポーネントへ移し、共有ファイルへの書き込み前に対象と内容を確認する。渡し先が受け取るまでは転送済みと報告しない。
4. bundle の場所、コンポーネント数、渡し先、実際に渡したファイル、視覚的根拠の不足を報告する。bundle にソースと story はあるが、描画済みの screenshot はない。このスキルではツールの出力を `src/` に戻さず、コンポーネントも変更しない。
