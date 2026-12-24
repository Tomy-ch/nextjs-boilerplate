---
name: submit-pr
description: "Prepare, confirm and publish a Japanese pull request."
---

# Submit Pr

1. Check auth, current branch, clean status and existing PR.
2. Use the PR base when present or the live release resolver for a new PR; reconcile the base without rewriting history.
3. Offer implementation and test review separately with reasons.
4. Compose the Japanese title and body from the complete diff and .github/pull_request_template.md.
5. If this PR fulfills its originating issue's acceptance conditions, include the exact issue URL and proposed Development link in the PR approval, along with any automatic closure that merging into the default branch would cause. Base completion on the issue's conditions and the available verification, not the branch name or references in the body. Show base, head, title, body and draft/ready choice for approval. For an existing PR, respect the confirmation required by AGENTS.md.
6. Push the explicit feature branch with the pre-push hook and secret scan enabled. If a check fails, report its verdict, resolve its cause and retry through the same hook.
7. Create the PR or verify the existing one; update its text only when authorized.
8. Read the actual URL and base. After creation run `CLOSED_LOOP_CODEX=1 .agents/closed-loop/marks.sh prOpenedAt`.
9. For an approved, complete issue-origin PR, use the PR's GitHub **Development** sidebar to link the originating issue if it is not already linked. A body reference does not satisfy this step. Verify that the exact issue URL appears in `gh pr view <pr> --json closingIssuesReferences --jq '.closingIssuesReferences[].url'`. If the PR is opened while acceptance checks are pending, return to this step once the conditions are met and before merging. If the link cannot be created or verified, report the PR and issue URLs and leave the link explicitly pending.
10. After successfully creating or updating an approved PR, handle any required issue linking and report the PR result, then run `make ai-dev-tools-network-clean` as the final local action in the PR's current worktree. Skip cleanup for link-only operations or if the PR creation or update failed. If cleanup fails, report the failure alongside the published PR URL. The next Compose run recreates the network, including during CI follow-up work.
