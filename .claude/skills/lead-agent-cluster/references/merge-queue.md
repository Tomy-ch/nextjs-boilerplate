# Merge queue

How the lead takes a 「merge 可」 report to a merged PR. ADR
[0069](../../../../docs/adr/0069-git-workflow.md) owns the merge rules, and
`.github/settings/branch-protection.json` declares what the base branch requires. The live ruleset can differ
from the declaration, so read it before the first merge of a session:

```bash
gh api "repos/{owner}/{repo}/rules/branches/<base>"
```

Two of its values decide how the queue runs:

| Value | When it is on |
| --- | --- |
| `strict_required_status_checks_policy` | Every merge puts the remaining PRs behind. Each must take the base in and pass CI again |
| `required_approving_review_count` above 0 | A person other than the author has to approve on GitHub. The user's approval of the queue does not satisfy it, and neither the lead nor `--admin` may stand in for it |

## 1. Check the report

```bash
gh pr view <PR> --json headRefOid,baseRefName,isDraft,mergeStateStatus,reviewDecision,labels,body,comments,closingIssuesReferences
gh pr checks <PR>
gh api graphql -F owner='{owner}' -F repo='{repo}' -F pr=<PR> -f query='
  query($owner:String!,$repo:String!,$pr:Int!){repository(owner:$owner,name:$repo){pullRequest(number:$pr){
    reviewThreads(first:100){totalCount nodes{isResolved comments(first:1){nodes{url}}}}}}}'
```

`gh pr view` does not return review threads, which is why the last command exists.

| Look at | Return it to the worker when |
| --- | --- |
| Whose it is | Not returned but left out: a PR that is not in 担当, such as one from Dependabot, is not queued. Mention it to the user. The author does not tell you, since every window uses the same account |
| Files | `gh pr diff <PR> --name-only` lists a path outside the assigned area that the PR does not explain |
| Head | It differs from the SHA in the report |
| Base | It is not the line this work was meant for |
| Checks | A required one failed, is still running, or was never reported. An old base can lack a check added since |
| Reviews | Neither the report nor a PR comment says which reviews ran and what became of the findings, or commits after the last review are unexplained |
| Bot comments and threads | A finding is unanswered. Unresolved threads can block the merge |
| Runtime verification | A request-time seam moved and the report names neither the path exercised nor the reason it could not be |
| Issue | The report says 完了 and the Development link is missing |

A PR whose baseline images moved also needs `baseline-approve` from the user. Put it in 所有者待ち with the link
to the comparison; do not queue it as ready.

`BLOCKED` right after a draft becomes ready, or after a push, usually means checks are running, and `UNKNOWN`
means GitHub has not computed the state. Read again before acting on either.

## 2. Ask for the queue

One `AskUserQuestion` for the queue as it stands, after showing it:

```text
| 順 | PR | base | head | 何が変わるか | 閉じる issue | 気をつける点 |
```

- Question: 「この順で merge し、表の issue を閉じますか？ base の取り込みだけで head が変わった場合は、CI が通ればこのまま進めます」
- When the queue will use the `sync-before-merge` label (below), say so in the question: it lets CI push to
  those branches
- Options: 「この順で merge する」 / 「一部だけ merge する」 / 「順を変える」 / 「merge しない」

The condition belongs in the question because taking the base in creates a new head, and the user should
know that before agreeing.

**The approval covers these PRs, their bases and heads, and these issues.** Ask again when a worker pushes any
other change, when resolving a conflict changed the code, when a PR's base changes, or when a PR joins the
queue.

## 3. Execute

One PR at a time. Before each one:

1. **Up to date?** If the rules are strict and the base has moved, have the branch updated, in one of two ways:
   - **By the worker**, through `/resolve-merge`. It asks the user about its commit and push in that window
     each time, so put it in 所有者待ち.
   - **By CI**, with the `sync-before-merge` label, when the user approved it with the queue. It works in PR
     number order (`.github/workflows/README.md`, *Keep a PR up to date before merging*), so use it only
     when that agrees with the approved order. It does nothing in a repository where the workflow's App
     credentials are not configured: if the head has not moved after a run, fall back to the worker.
2. **Is the new head only the base?** Compare the PR's own change before and after the update:

   ```bash
   set -e
   git fetch origin <base> <branch>
   git rev-parse --verify --quiet "<approved-SHA>^{commit}"
   git rev-parse --verify --quiet "<new-SHA>^{commit}"
   before=$(git diff "origin/<base>...<approved-SHA>" | git patch-id --verbatim | cut -d' ' -f1)
   after=$(git diff "origin/<base>...<new-SHA>" | git patch-id --verbatim | cut -d' ' -f1)
   test -n "$before" && test "$before" = "$after" && echo same
   ```

   Only `same` keeps the approval. Anything else, an error included, goes back to the user.
   `--verbatim` matters: the other modes ignore whitespace, and in YAML indentation is meaning.

3. **Are the checks green on that head?** Wait for them without judging from the wait itself, then read them again.
   Tie each wait to one head SHA, and start a new one when the head moves.
4. **Merge that exact head**, so a push in between makes the merge fail instead of slipping in:

   ```bash
   gh pr merge <PR> --merge --match-head-commit <SHA>
   ```

   A PR whose body declares a squash, the exception ADR 0069 allows, takes `--squash` instead.

Decide from the exit code of each command. A pipe such as `check | tail` reports the exit code of `tail`.

When one PR fails, take it out, return it to its worker, and continue with those that do not depend on it. Do
not disable a check, bypass a rule, or merge with `--admin` to keep the queue moving.

## 4. After each merge

- Read the issue's state. If the user approved closing it and the report said 完了, close it when it is still
  open. If a keyword closed an issue that has work left, reopen it and say why.
- Tell the worker who owned the PR, who then posts the handover and stamps the merge, and every window waiting
  on it.
- Tell windows whose work overlaps with the change to consider taking the base in.
  [`docs/rules.md#workflow`](../../../../docs/rules.md#workflow) owns when that is worth it.

## When a new release line is cut

Once the user starts a release, merge nothing more into that line until they say it is done, even from an
approved queue. A change that lands after the notes are written ships unannounced.

`make base-branch` then names the new line, while open PRs still target the old one. Which of them move is the
user's decision. For each that does, changing the base with `gh pr edit <PR> --base <line>` is not enough: the
worker takes the new line in, CI runs again, and the report is sent again.
