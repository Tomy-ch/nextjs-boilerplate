## Graphify の開発用コマンド
.PHONY: graphify-update ## AST をローカルで抽出してコードグラフを更新する
.PHONY: graphify-export ## コードグラフからノード・エッジ・メタデータの JSON を生成する
.PHONY: graphify-fetch ## 作業のベースに対応する共有グラフを取得する
.PHONY: graphify-check ## 分割 JSON がコードグラフと一致するか確認する

graphify-update:
	@graphify extract . --code-only --max-workers 4

graphify-export:
	@pnpm exec tsx scripts/graphify-export

graphify-check:
	@pnpm exec tsx scripts/graphify-export --check

graphify-fetch:
	@pnpm exec tsx scripts/graphify-share
