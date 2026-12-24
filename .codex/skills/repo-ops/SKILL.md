---
name: repo-ops
description: "Diagnose a failed repository command, hook or local toolchain setup."
---

# Repo Ops

1. Capture the failing command, exit status, worktree and exact diagnostic.
2. For a version mismatch compare executable resolution with mise.toml; for pnpm install compare the importer, lockfile and package-manager pin; for a hook read .lefthook.yaml and the complete named gate log.
3. For a port collision identify the owning worktree and choose an unused explicit port.
4. Inspect the relevant Make target in .makefiles/README.md.
5. Apply the narrow recovery, rerun the original operation, and report what is still blocked.
6. Confirm installations and any exceptional hook bypass separately.
7. When worktree removal is authorized, run `make ai-dev-tools-network-clean` from the worktree being removed before deleting it. This command removes only the unused Compose network owned by that worktree. `make review-clean` already attempts the same cleanup for each selected worktree before removing it.
