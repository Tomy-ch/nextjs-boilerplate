## 依存監査ゲート（pnpm audit）
.PHONY: audit ## 修正版のある high / critical の依存脆弱性でゲートする

# ゲートの閾値と抑止の扱いは docs/adr/0054-security-operations.md を参照。
# 判定とレポートは scripts/audit-gate が担う。
audit:
	@command -v pnpm >/dev/null 2>&1 || { echo "❌ pnpm が PATH にありません。make install-tools を実行し、shell の mise activate を済ませてください。"; exit 1; }
	@pnpm exec tsx scripts/audit-gate
