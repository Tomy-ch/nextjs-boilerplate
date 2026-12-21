## リリースタグと GitHub Release の作成

.PHONY: tag-patch ## パッチ版のタグと GitHub Release を作成する
.PHONY: tag-minor ## マイナー版のタグと GitHub Release を作成する
.PHONY: tag-major ## メジャー版のタグと GitHub Release を作成する

tag-patch:
	@pnpm exec tsx scripts/release tag patch

tag-minor:
	@pnpm exec tsx scripts/release tag minor

tag-major:
	@pnpm exec tsx scripts/release tag major
