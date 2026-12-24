---
name: impl-issue
description: "Implement a GitHub issue through the selected commit, PR or merge milestone."
---

# Impl Issue

1. Read the issue and resolve the six modes with the user: milestone (commit/PR/merge), review disposition, out-of-scope issues, trip-wire handling, derivation of undecided items and plan depth.
2. Verify the live base and a dedicated worktree.
3. Record acceptance conditions, affected paths, documents, checks and non-goals.
4. Obtain independent Codex plan input appropriate to the selected mode and user approval before editing; disclose unavailable model independence.
5. Run `CLOSED_LOOP_CODEX=1 .agents/closed-loop/marks.sh <name>` at each boundary, using `planApprovedAt` on approval and `implStartedAt` when implementation starts.
6. Route screen work to $new-feature and skill edits to $manage-skill.
7. Stop at AGENTS.md trip wires and at unplanned paths.
8. Reconcile the implementation against the plan, run $settle-comments and offer $impl-review and $test-review separately.
9. Use $commit and $submit-pr only up to the chosen milestone. Pass $submit-pr the originating issue URL, its acceptance conditions and the evidence showing which conditions are complete. Show the exact destination and content before any issue comment or baseline publication and obtain approval for that external write.
10. At merge scope verify the PR base, required checks and authority immediately before merging. If the PR fulfills the issue, use the verification in $submit-pr to confirm its Development link before merging. After the merge run `CLOSED_LOOP_CODEX=1 .agents/closed-loop/marks.sh mergedAt`.
11. If close-out includes authorized worktree removal, run `make ai-dev-tools-network-clean` from that worktree before removing it. Keep the local branch.
