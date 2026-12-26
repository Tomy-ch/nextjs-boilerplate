## ブランチ保護ルールを設定する
.PHONY: branch-protection-apply ## .github/settings/rulesets/ のブランチルールセットを対象リポジトリにPOST

# 宣言の name がファイル名と同じことは actions-required-check-lint が守る。適用済みの名前は送らず、
# 途中で止まった後の再実行が残りから続く。
# 上書きはしない。リポジトリ側で調整した値を消すためである。
BRANCH_RULESETS_DIR := .github/settings/rulesets

branch-protection-apply:
	@set -e; \
	set -- $(BRANCH_RULESETS_DIR)/*.json; \
	if [ ! -f "$$1" ]; then \
		echo "❌ .github/settings/rulesets/ に適用する宣言がありません（リポジトリルートで実行してください）。"; \
		exit 1; \
	fi; \
	REPO=$$(gh repo view --json name,owner -q '.owner.login + "/" + .name'); \
	echo "🔧 $$REPO へブランチルールを適用します..."; \
	APPLIED=$$(gh api --paginate "repos/$$REPO/rulesets?includes_parents=false" -q '.[].name'); \
	for RULESET in "$$@"; do \
		if printf '%s\n' "$$APPLIED" | grep -Fqx -e "$$(basename "$$RULESET" .json)"; then \
			echo "  🟡 $$RULESET は適用済みの名前なので送りません"; \
			continue; \
		fi; \
		RESPONSE=$$(mktemp); \
		if ! gh api \
			--method POST \
			-H "Accept: application/vnd.github+json" \
			-H "X-GitHub-Api-Version: 2022-11-28" \
			/repos/$$REPO/rulesets \
			--input "$$RULESET" \
			--verbose \
			> $$RESPONSE 2>&1; then \
				echo ""; \
				echo "❌ $$RULESET の適用で gh api が失敗しました。"; \
				echo "------ GitHub API の応答 ------"; \
				cat $$RESPONSE; \
				echo "------------------------------"; \
				echo ""; \
				echo "👉 上のエラーを確認してください。"; \
				echo "👉 API の互換性が原因の場合は、パッケージマネージャで GitHub CLI (gh) を更新してください。"; \
				echo ""; \
				rm -f $$RESPONSE; \
				exit 1; \
		fi; \
		rm -f $$RESPONSE; \
		echo "  ✔ $$RULESET"; \
	done; \
	echo "✅ ブランチルールを $$REPO に適用しました。"
