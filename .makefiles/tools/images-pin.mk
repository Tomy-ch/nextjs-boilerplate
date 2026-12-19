## container image の digest ピン
.PHONY: images-pin-resolve ## image:tag を digest へ解決しロックファイルを更新する
.PHONY: images-pin-apply ## ロックファイルを元に image 参照を digest へ固定する
.PHONY: images-pin-check ## image 参照がロックファイル通り固定済みか検証する (書き換えなし・CI / hook 用)

# 0 で検疫を無効にする。採用時の判定は .makefiles/README.md を参照。
IMAGES_PIN_MIN_AGE_DAYS ?= 14

IMAGES_PIN := pnpm exec tsx scripts/images-pin

images-pin-resolve:
	@command -v pnpm >/dev/null 2>&1 || { echo "❌ pnpm が PATH にありません。make install-tools を実行し、shell の mise activate を済ませてください。"; exit 1; }
	@$(IMAGES_PIN) resolve --min-age-days=$(IMAGES_PIN_MIN_AGE_DAYS)

images-pin-apply:
	@command -v pnpm >/dev/null 2>&1 || { echo "❌ pnpm が PATH にありません。make install-tools を実行し、shell の mise activate を済ませてください。"; exit 1; }
	@$(IMAGES_PIN) apply

images-pin-check:
	@command -v pnpm >/dev/null 2>&1 || { echo "❌ pnpm が PATH にありません。make install-tools を実行し、shell の mise activate を済ませてください。"; exit 1; }
	@$(IMAGES_PIN) check
