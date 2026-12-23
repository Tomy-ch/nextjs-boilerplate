## 開発用 Compose

DEV_TOOLS_COMPOSE := project="$$(pnpm exec tsx scripts/dev-tools-network-clean --project-name)" && test -n "$$project" && \
	DEV_TOOLS_WORKTREE_ID="$$project" docker compose --project-name "$$project" -f docker-compose.dev-tools.yml

.PHONY: dev-tools-network-clean ## この作業ツリーの未使用な開発用 Compose ネットワークを片付ける
dev-tools-network-clean:
	@pnpm exec tsx scripts/dev-tools-network-clean
