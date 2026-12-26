## 機械の負荷
#
# 重い検査（build / e2e / VRT など）を手元で始める前に、機械の余力を見る。

.PHONY: load-status ## 機械の負荷帯と 1 窓あたりの CPU 配分を表示する
load-status:
	@pnpm exec tsx scripts/load-band
