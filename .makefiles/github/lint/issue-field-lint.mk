## 実装タスクの issue が必須項目を持っているかの検査
.PHONY: issue-field-lint ## 実装タスクの issue が、テンプレートの必須項目を実際に持っているかを見る

# 検査は未解決の issue が対象。必須欄を別途検査する理由は .makefiles/README.md を参照。
issue-field-lint:
	@pnpm exec tsx scripts/issue-field-lint
