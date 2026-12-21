## package.json の版をリリースブランチ名へ合わせるコマンド
# 版の出所と各コマンドの用途は .makefiles/README.md を参照。

.PHONY: version-stamp ## ブランチ名(REF=release/vX.Y.Z)から package.json の version を書き換えます
.PHONY: version-stamp-commit ## 同じ焼き込みを、変わったときだけコミットまで行います(リリース手順用)
.PHONY: version-stamp-check ## package.json の version がブランチ名と一致するか検査します

REF ?=

# REF はレシピへ展開せず環境変数で渡す。理由は .makefiles/README.md を参照。
PACKAGE_VERSION_REF := $(strip $(REF))
export PACKAGE_VERSION_REF

version-stamp:
	@command -v pnpm >/dev/null 2>&1 || { echo "❌ pnpm が PATH にありません。make install-tools を実行し、shell の mise activate を済ませてください。"; exit 1; }
	@pnpm exec tsx scripts/package-version stamp

version-stamp-commit:
	@command -v pnpm >/dev/null 2>&1 || { echo "❌ pnpm が PATH にありません。make install-tools を実行し、shell の mise activate を済ませてください。"; exit 1; }
	@pnpm exec tsx scripts/package-version commit

version-stamp-check:
	@command -v pnpm >/dev/null 2>&1 || { echo "❌ pnpm が PATH にありません。make install-tools を実行し、shell の mise activate を済ませてください。"; exit 1; }
	@pnpm exec tsx scripts/package-version check
