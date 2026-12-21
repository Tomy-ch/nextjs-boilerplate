## GHのラベルを操作する
.PHONY: labels-create-default ## .github/settings/labels.json にある未登録のラベルを作成する
.PHONY: labels-delete-all ## 対象リポジトリのラベルをすべて削除する

GITHUB_SETTINGS := pnpm exec tsx scripts/github-settings

labels-delete-all:
	@$(GITHUB_SETTINGS) delete-all

labels-create-default:
	@$(GITHUB_SETTINGS) create
