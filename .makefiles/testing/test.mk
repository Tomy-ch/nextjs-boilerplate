## テスト
# 失敗だけを確認するときは `make test-failures` を使う。出力形式は .makefiles/README.md を参照。
# `SHARD` は環境変数として渡す（.makefiles/README.md のレシピ規約）。
SHARD ?=
export SHARD

TEST_REPORT_JSON := tmp/test-report.json
TEST_LOG := tmp/test.log
TEST_REPORTERS := --reporter=dot --reporter=json --outputFile=$(TEST_REPORT_JSON)

.PHONY: test-full ## カバレッジを測定し、100% のしきい値を検証する
test-full:
	pnpm test $(TEST_REPORTERS)

.PHONY: test-cached ## Vitest のキャッシュを利用してテストを高速に実行する
test-cached:
	pnpm test:cached

## 分割実行
#
# カバレッジのしきい値は合流側で判定する（.makefiles/README.md の `test-shard`）。
# blob の置き場。既定の `.vitest-reports` を使わないのは、**ドットで始まる名前を
# upload-artifact の glob が拾わない**ため。台が書いても成果物が空で上がり、束ねる側は
# 「1 台も届いていない」としか言えなくなる。追跡しない置き場は tmp に揃える。
TEST_BLOB_DIR := tmp/test-blob

# 終了コードとログ末尾は blob と別の場所に保存し、CI でも別々に受け渡す。
TEST_SHARD_STATUS_DIR := tmp/test-shard-status

# ケースに現れない失敗も合流側へ届けるため、各台の終了コードとログ末尾を別に保存する。
.PHONY: test-shard ## 分割の 1 台ぶんを走らせ、blob と自分の終了コードを書き出す (SHARD=<i>/<n>)
test-shard:
	@test -n "$$SHARD" || { echo "❌ SHARD=<i>/<n> を渡してください。例: make test-shard SHARD=1/4"; exit 1; }
	@mkdir -p $(TEST_SHARD_STATUS_DIR)
	@name=$$(printf '%s' "$$SHARD" | tr / -); \
		log=$(TEST_SHARD_STATUS_DIR)/shard-$$name.log; \
		VITEST_SHARDED=1 pnpm exec vitest run --coverage --no-cache --shard="$$SHARD" \
			--reporter=blob --outputFile=$(TEST_BLOB_DIR)/blob-$$name.json \
			> $$log 2>&1; status=$$?; \
		cat $$log; \
		{ echo "shard=$$SHARD"; echo "exit=$$status"; echo "--- tail ---"; tail -n 40 $$log; } \
			> $(TEST_SHARD_STATUS_DIR)/shard-$$name.status; \
		rm -f $$log; \
		exit $$status

# 結果の欠落をカバレッジ不足と取り違えないよう、合流前に確認する（.makefiles/README.md）。
.PHONY: test-shards-verify ## 分割の結果が全台ぶん届いているかを確かめる (合流の前)
test-shards-verify:
	@pnpm exec tsx scripts/test-shards verify $(TEST_BLOB_DIR)

.PHONY: test-merge ## 分割の blob を合流させ、カバレッジのしきい値を検証する
test-merge:
	@pnpm exec vitest run --mergeReports=$(TEST_BLOB_DIR) --coverage $(TEST_REPORTERS)

# 手元は `test-full`、CI の合流側は `test-merge` を指定する。報告形式は .makefiles/README.md を参照。
TEST_RUN ?= test-full

.PHONY: test-failures ## テストを走らせ、失敗したケースだけを出す (TEST_RUN=test-merge で合流側)
test-failures:
	@$(MAKE) --no-print-directory $(TEST_RUN) > $(TEST_LOG) 2>&1; status=$$?; \
		tail -n 400 $(TEST_LOG) > $(TEST_LOG).tail; \
		pnpm exec tsx scripts/test-report $(TEST_REPORT_JSON) $(TEST_LOG).tail /dev/stdout \
			$(TEST_SHARD_STATUS_DIR); \
		exit $$status
