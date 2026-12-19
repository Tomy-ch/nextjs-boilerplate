## setup-mise の版 / digest / キャッシュキーの整合 Lint
# 検査が必要な理由と終了コードは .makefiles/README.md を参照。
.PHONY: actions-mise-pin-lint ## setup-mise の版 / digest / キャッシュキーが揃っているか検査

ACTIONS_MISE_PIN_LINT := pnpm exec tsx scripts/actions-mise-pin-lint

actions-mise-pin-lint:
	@command -v pnpm >/dev/null 2>&1 || { echo "❌ pnpm が PATH にありません。make install-tools を実行し、shell の mise activate を済ませてください。"; exit 1; }
	@$(ACTIONS_MISE_PIN_LINT)
