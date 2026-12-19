## 基準画像のリポジトリ操作
#
# 保管先とサブモジュールの構成は .makefiles/README.md と baseline/README.md を参照。
.PHONY: setup-baseline-store ## 基準画像のリポジトリを用意し baseline/images へ配線 (張り替えも可)
.PHONY: setup-baseline-app ## 撮り直しに使う GitHub App を secret へ登録
.PHONY: baseline-prune ## 基準画像の履歴のうち、生きた ref から到達しないものを破棄

setup-baseline-store:
	@pnpm exec tsx scripts/setup/baseline-store images

setup-baseline-app:
	@pnpm exec tsx scripts/setup/baseline-store app

# 算出と書き換えを一度に行い、確認したコミットと実際の破棄対象のずれを防ぐ。
# 実行は人が起こす。月次の監視は .makefiles/README.md を参照。
baseline-prune:
	@command -v pnpm >/dev/null 2>&1 || { echo "❌ pnpm が PATH にありません。make install-tools を実行し、shell の mise activate を済ませてください。"; exit 1; }
	@pnpm exec tsx scripts/baseline-store prune $(if $(filter 1,$(DRY_RUN)),--dry-run,)
