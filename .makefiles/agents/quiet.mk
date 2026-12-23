## エージェント向けの静音実行
# 静音実行の用途と対象外のターゲットは .makefiles/README.md を参照。

# 置き場所は gitignore 済みの tmp/ 配下。worktree ごとに独立するので窓を跨いだ衝突もない。
AI_LOG_DIR ?= tmp/ai-logs
export AI_LOG_DIR

.PHONY: clean-ai-logs ## エージェント用ログ（tmp/ai-logs）を削除する

# `ai-` で始まる名前は静音実行に予約する（.makefiles/README.md）。
ai-%:
	@mkdir -p -- "$$AI_LOG_DIR" || exit $$?; \
	run_dir=$$(mktemp -d -- "$$AI_LOG_DIR/$*.XXXXXXXX") || exit $$?; \
	log="$$run_dir/output.txt"; \
	$(MAKE) --no-print-directory $* $(if $(filter baseline-push,$*),BASELINE_CREATE_ONLY=1) >"$$log" 2>&1; \
	status=$$?; \
	if [ "$*" != clean-ai-logs ]; then \
		{ ln -s -- "$${run_dir##*/}/output.txt" "$$run_dir/latest" && \
			mv -f -- "$$run_dir/latest" "$$AI_LOG_DIR/$*.txt"; } 2>>"$$log" || { \
			if [ $$status -eq 0 ]; then \
				printf '%s\n' "$$log を読んでください（最新ログへのリンクを更新できませんでした）"; \
				exit 1; \
			fi; \
		}; \
	fi; \
	if [ $$status -ne 0 ]; then \
		printf '%s\n' "$$log を読んでください（make $* が exit $$status で失敗）"; \
	fi; \
	exit $$status

clean-ai-logs:
	@rm -rf -- "$$AI_LOG_DIR"
