## 落ちた基準画像を手元で見直す
#
# 作業ツリーと CI の引数の扱いは .makefiles/README.md を参照。
# 比較も撮り直しも行わず、コンテナも置き場も要らないため。
.PHONY: vrt-review ## 落ちた story を使い捨ての作業ツリーで開く (CI のコメントが出す 1 行)
.PHONY: e2e-review ## 落ちた画面を使い捨ての作業ツリーで開く (CI のコメントが出す 1 行)
.PHONY: review-clean ## 見直しで生やした作業ツリーを登録ごと片付ける

# 見る対象のブランチと、CI の実行 id。RUN を渡すと、その実行が撮った一式も落として配る。
BRANCH ?=
RUN ?=

# 見る範囲。撮影の側 (vrt.mk / e2e.mk) が持つ VRT_ONLY / E2E_ONLY と同じ集合を、同じ名前で受ける。
# 宣言をここでも持つのは、片方のファイルの宣言に暗黙依存すると include の順序を変えただけで静かに
# 空になるため。
VRT_ONLY ?=
E2E_ONLY ?=

# 待ち受けるポート。開発サーバ (3000) / Storybook (6006) / make e2e (3100) のどれとも別にする。
# 塞がっていれば手前で止まるので、そのときは空いている番号をここへ渡す。
VRT_REVIEW_PORT ?= 6106
E2E_REVIEW_PORT ?= 3200

vrt-review:
	@pnpm exec tsx scripts/review vrt \
		--branch "$(BRANCH)" --only "$(VRT_ONLY)" --run "$(RUN)" --port $(VRT_REVIEW_PORT)

e2e-review:
	@pnpm exec tsx scripts/review e2e \
		--branch "$(BRANCH)" --only "$(E2E_ONLY)" --run "$(RUN)" --port $(E2E_REVIEW_PORT)

review-clean:
	@pnpm exec tsx scripts/review clean
