---
name: commit
description: "Group local changes into scoped commits with Japanese subjects."
---

# Commit

1. Run pnpm fix, then inspect the current branch, HEAD, index, unstaged and untracked files, merge state and the branch's PR status.
2. Stop on a protected branch or unfinished Git operation.
3. Respect staged-only and dry-run scopes.
4. Propose groups by intent and get approval.
5. Stage explicit paths per group, use an allowed commitlint prefix and Japanese subject.
6. Commit with `CLOSED_LOOP_CODEX=1 git commit`, through the commit-msg hook. If it rejects the subject, correct the subject. Then verify the resulting commits and remaining changes. Only post-commit records `commitAt`.
7. Leave the push to $submit-pr.
