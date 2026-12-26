# From the PR to the report in this repository (worker)

What `/cluster-worker` §2 needs added here. `/impl-issue` runs with scope `pr`, which ends at the open PR. The worker still does
what its Step 8 places before the merge.

## 1. Before the report

1. **Harvest.** Once CI is green, put the general form of what was fixed into the document that owns it. Those documents are
   usually outside the approved plan, so name the paths in a question before editing them.
2. **Runtime verification**, when a request-time seam moved. Use an assigned port.
3. **Baseline images.** When they moved, put the link to the comparison in the report.
4. **The record.** `/submit-pr` does not rewrite the body of an open PR. Put what happened after it opened in one PR comment: the reviews and what became of their
   findings, later decisions, the harvest, and what `/impl-issue` Step 9 takes from the run record. Leave an unfixed security finding out of it.
   The queue reads the review records in the body, so also ask the lead to add the scope, the model and the outcome of each later review there.
5. **The docker network.** When a local run made one, remove it with `make ai-dev-tools-network-clean`.

Each commit made here is unreviewed. Run `/settle-comments` when it touched code, then send the estimate for the reviews again.
Every push, edit and comment goes through the lead.

## 2. While other windows run

- When the work needs a file another window is changing, or a serial resource, tell the lead before editing.
- Use only the assigned ports.
- After a new branch is cut in the same worktree, run `pnpm install --frozen-lockfile` again.
