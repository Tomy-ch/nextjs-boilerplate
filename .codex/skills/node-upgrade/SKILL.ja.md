> **このファイルは [`SKILL.md`](SKILL.md) の日本語訳です。**
> 直接編集しないでください。変更は英語の canonical な `SKILL.md` を先に更新し、そのうえでこの日本語訳を同期してください。
> スキルとして読み込まれるのは `SKILL.md` だけです。このファイルは人間が読むための翻訳です。

# Node Upgrade

1. `mise.toml` と ADR 0003・0004・0110 を読む。依頼に版が含まれていても、厳密な `X.Y.Z` の目標をユーザーに確認する。確認前にファイルを変更したり更新コマンドを実行したりしない。現在の release ベースから feature ブランチで作業する。
2. 目標 line の release note、破壊的変更、LTS 状態、Next.js と React との互換性を調べる。major 変更の影響を適用前に示す。
3. `mise.toml` の `[tools]` にある `"core:node"` の値だけを変え、backend prefix を保持する。このスキルの書き込み範囲はその値と pnpm が再生成する lockfile。`package.json`、生成物、ほかの root 設定は変更しない。
4. `make install-tools` をユーザーに実行してもらい、`node --version` が目標に一致することを確認する。エージェントは machine toolchain をインストールしない。目標 runtime で `pnpm install` を実行し、lockfile 差分を確認する。
5. 目標 runtime で `pnpm lint`、`make ai-test-full`、`make ai-scripts-test`、`pnpm build` を実行し、実際の結果を報告する。未実行の確認を成功と扱わない。
6. `@types/node` の major を runtime と比較し、必要な更新は ADR 0004 に従う別 PR として報告する。CI は `mise.toml` を読むので workflow に pin を重複させない。`$commit` と `$submit-pr` は依頼されたときだけ使う。
