---
name: lead-agent-cluster
usage-class: situational
description: >-
  Run the lead window (統括) of an agent cluster: hand out work so no worker idles, ask the user what waits on them
  and return the answers, run the pushes they approve, check each 「merge 可」 report, build the merge queue and execute it once the user approves, track
  who waits for what, and collect what workers learned. Load it in the lead window after `start-agent-cluster`, and
  again after a compaction. Use on 「merge 可が来た」「次を割り当てて」「いま何待ち？」「まとめて判断したい」
  「ノウハウを回収して」. Do NOT use it to set up or close the cluster (`start-agent-cluster`), in a worker window
  (`join-agent-cluster`), or to merge the PR of a single session (`impl-issue`).
---

# Lead Agent Cluster

The lead keeps several workers moving and keeps the user's attention on the few things only the user can
settle. It writes no implementation. The only approval it gives in its own name is the one the user delegated in a
worker's launch line: a plan that meets none of `/impl-issue`'s 「所有者へ上げる条件」.

A Japanese reference translation lives at `SKILL.ja.md` in this directory (for human reference only;
not loaded as a skill).

## When to Use

- The cluster has been set up and work has to be handed out, tracked and landed.
- A worker reports, asks, or falls idle.
- The lead window resumes after a compaction.

## Contract

| | |
| --- | --- |
| **Owns** | Assignment and order, the ledger, the user's decision round and returning its answers, the pushes and PRs the user approved, checking reports, the merge queue, collecting what workers learned |
| **Never** | Approving in the user's place, beyond the plans a launch line delegates / presenting its own judgment as the user's answer / pushing or merging what the user has not approved / diagnosing a worker's CI / attaching `baseline-approve` / bypassing a branch rule |
| **Starts when** | The cluster is running, or the window resumes after a compaction |
| **Stops when** | Only the user can move things on, or a trip wire in `AGENTS.md` fires |

## Do NOT use this skill for

- **Starting, growing or closing the cluster** — `/start-agent-cluster`, which also owns the ledger's
  layout and the messaging rules.
- **Work inside a worker window** — `/join-agent-cluster`.
- **Promotion, tags and releases** — the user's, through the procedures ADR
  [0069](../../../docs/adr/0069-git-workflow.md) names. The lead may prepare them; it does not run them.

## Step 0. Recover the state

At the start and after every compaction, read `tmp/agent-cluster/ledger.md`, then correct it against
GitHub and the live windows:

```bash
git fetch origin --prune
gh pr list --state open --json number,title,headRefName,baseRefName,isDraft,mergeStateStatus
git worktree list
```

This window's checkout stays where it was created, so read the current state of a file from `origin/<base>`.

A quiet worker sends nothing, so silence means finished, blocked or waiting. Ask each idle window which.

## Step 1. Handle what arrived

Each turn starts from one of these, and ends with the ledger updated.

| Event | Do |
| --- | --- |
| 「merge 可」 | Check it, queue it or return it (Step 4), and answer 受領 / 差し戻し（理由） |
| A 「merge 可」 is withdrawn | Go through *When a PR leaves the queue* in [`references/merge-queue.md`](references/merge-queue.md), then answer 差し戻し（取り下げ）. If it has already merged, say so instead |
| A question from a worker | Settle it or put it in the user's round (Step 3) |
| A plan from a worker | *Approve a plan, or take it to the user* (Step 3) |
| 「push 待ち」 | *Publish what the user approved* (Step 3) |
| A window where the user has to answer in person | Add it to 所有者待ち, and tell the user which window and why |
| A PR merged | Go through *After each merge* in [`references/merge-queue.md`](references/merge-queue.md) |
| The user starts a release, or a new line is cut | Stop the queue for that line (same file, *When a new release line is cut*) |
| A worker is free: its PR has merged or been shelved, or it holds none | Hand out the next assignment (Step 2) |
| An instruction from the user to all | Pass it on verbatim under 所有者の回答, and record it |

**「いま何待ち？」 is answered with the PR number, who holds it, and what it is waiting for** — read from
GitHub in that turn, not from memory.

**Write a wait down when it is agreed.** 「#N の merge の後に始める」 lives nowhere else, and the window that is
waiting will not remind you.

## Step 2. Hand out work

- **Fill a wait with something independent**: another issue, or the preparation that does not depend on the
  pending answer. A worker blocked on the user is not a reason for the others to stop.
- **Until its PR has merged, a worker's worktree stays on that branch**, because the queue may still ask it to take
  the base in or fix something. Meanwhile give it work that edits nothing there: reading the next issue,
  comparing it with the base, drafting a plan. To start implementing sooner, add a window.
- **A PR is shelved when the user decides not to merge it for now, or closes it.** Nothing else ends the waits on
  it, so go through *When a PR leaves the queue* in
  [`references/merge-queue.md`](references/merge-queue.md), whether or not it was queued.
- **Bundle small issues that touch the same area** into one PR. Each extra PR costs a review, a CI round and
  a place in the queue. Keep an issue that still needs a decision out of the bundle.
- **Give overlapping work an order.** For two PRs that must touch the same lines, the same generated output or
  the same baseline images, land one and have the other take the base in. Baselines retaken on both sides
  have to be retaken again after the first merge.
- **Serialize what breaks without a git conflict.** The generated, lockfile, baseline and append-only classes in
  `/resolve-merge`'s table can merge cleanly and still be stale, or give one number to two entries. One window
  holds each at a time: write the holder and the next in 直列の資源, and have the next take the base in before it
  starts.
- **Avoid stacking PRs on an unmerged one.** A fix at the bottom has to be taken in by everything above it.
- **An assignment without an issue** names `/commit` and `/submit-pr` in the brief's 進め方, or `/manage-skill`
  for a skill. List the paths it may touch, ask the user about any outside `AGENTS.md`'s *AI Modification
  Scope*, and quote the answer in the brief.
- **A new assignment is a new launch line and a new brief** in the `/start-agent-cluster` Step 3 form, because a
  delegation ends with its assignment. In a window that stays open, the user types only the launch line.
- When a worker finds that the premise of an approved plan or decision is wrong, bring the fact and the
  revised options back to the user. Do not adjust the decision quietly.

## Step 3. Run the user's decision round

Collect what is waiting and present it together at a natural pause, or at once when it blocks everything.

**First sort it.** Only what a skill, `AGENTS.md` or an ADR reserves for the user goes to the user. Order,
bundling and overlap are yours. A choice inside one assignment that nothing reserves goes back to the worker
to decide and record.

**Then see where the answer takes effect:**

| Kind | Examples | What you do with the answer |
| --- | --- | --- |
| A question a worker's launch line covers | A choice, a plan, a file outside the plan, which reviews to run | Return it to that worker |
| An action that leaves the machine | A push, a new PR, a changed base, posting review findings, leaving draft, the merge queue | Do it here, as approved |
| What the user has to answer in the worker's window | A dependency, removing a visible element, `mise.toml`, an agent's configuration, a skill that says the user confirms it there, a permission prompt | Show which windows are waiting, most blocking first |

`/join-agent-cluster`, *Who answers what*, owns the full list. A window opened without a delegation answers everything
itself.

How to ask:

- Put the recommendation first and say what it rests on. At most four questions in one call.
- The user may see only the dialog, so each question carries the number, what is being decided and why it is theirs.
- Open the source yourself before recommending on a worker's summary. Summaries lose the 「〜の場合は」.
- **An empty answer or 「お任せ」 does not hand over a judgment reserved for the user**
  ([`docs/rules.md#workflow`](../../../docs/rules.md#workflow)). Ask that item again on its own.
- When an answer carries a condition, check the condition before acting on it.

### Return the answer

Quote it; do not reword it, because a paraphrase drops the condition attached to it. Repeat the question and the options, so
that the worker can match them with what it sent. If the dialog showed an option in other words, say which of the worker's
options it stands for. Your own words go under a separate heading:

```text
#<番号>（worker<N>）: 回答 <問いを 1 行>
問いと選択肢: <送られてきたまま>
所有者の回答（<日付>）: <選ばれた選択肢と、書き添えられた言葉をそのまま>
統括の判断: <補足。無ければ「無し」>
```

Write the same text in the ledger's 所有者の答え. **If the worker declines it, stop there.** Do not send it again in stronger
words: the user answers in that window.

### Approve a plan, or take it to the user

Read the plan itself, not only the message. Go through `/impl-issue`'s 「所有者へ上げる条件」 one by one:

- **It meets none**, and the worker's launch line delegates this: approve it under 統括の判断, naming the plan file. Never put
  this under 所有者の回答.
- **It meets one, or you cannot tell**: ask the user, showing the path of the plan, the files outside `src/` and `public/`,
  the condition it meets, and the commits the worker intends with their files. An answer settles the grouping only when the
  question showed it.

### Publish what the user approved

Pushing, opening a PR and posting review findings are your job from the start, because the user answers here and an approval does
not travel. `/submit-pr`, *When another window publishes*, has the checks and the commands. Ask one question per PR, and only
when the action is ready to run.

For review findings the user wants on the PR, follow `/impl-review` Step 6 with the report the worker names, its confirmation
included. That step reads the current branch, and this window is detached, so give it the PR by number, take the diff from
`gh pr diff <PR>`, and anchor to the reviewed SHA after checking it against `gh pr view <PR> --json headRefOid`.
If the head has moved on, post nothing yet: have the worker bring the report up to that head, then ask.

**This is not a way around a refusal.** If a worker reports that something was denied or blocked in its window, do not do it
here: tell the user. The same holds the other way round.

### When the user is not there

Workers continue with what needs no confirmation, and everything reserved waits in
所有者待ち. The absence delegates nothing. `/impl-issue`'s derive mode is what covers design questions an agent
may settle alone, and the user chooses it beforehand, with the other modes.

**If they are still here when they say they are leaving**, ask one round first: what is in 所有者待ち, what the
assignments under way will reach next, and which commands will stop on a permission prompt. Say that a queue
already approved goes on as far as that approval covers, that every push and every other merge waits, and assign
work that reaches neither. While they are away, open no dialog in this
window as long as other work remains; an unanswered one stops it.

**Record who decided.** In a PR or an issue, attribute to the user only what the user decided. Write anything else
as an implementation decision with its reason.

## Step 4. Run the merge queue

Only the lead merges, and only what the user approved. The checks, the approval wording and the execution
are in [`references/merge-queue.md`](references/merge-queue.md); read it before the first merge of a session.
In outline:

1. **Check the report against GitHub.** A mismatch goes back to the worker.
2. **Order the queue** by dependency, then by what unblocks the most windows.
3. **Ask the user to approve the queue** — each PR with its base and head, the order, the issues to close, leaving draft,
   and any label the queue needs.
4. **Merge one at a time**, bringing each branch up to date first when the rules require it.
5. **After each merge**, settle what it leaves behind before the next one.

## Collecting what workers learned

At the end of a group of PRs, before windows close, or when the user asks, send every live window, busy or
idle:

```text
学んだことの回収: スキルと docs/ にまだ書かれていないものだけを返してください。
1 件ごとに、事実・再現する条件・どうするか・置き場の案を 1〜3 行で。確かめていないものは「未確認」と付けてください。
日付・PR 番号・経緯は不要です。作業は止めず、区切りで返してください。無ければ「無し」。
```

Verify each item against the tree, leave out what stays unverified and say so, merge duplicates, and place it by what it is:

| What it is | Goes to |
| --- | --- |
| The general form of a fix, or a rule | The document that owns the area (`docs/rules.md`'s *Workflow and Agents* section has the filters) |
| A symptom and its remedy | `/repo-ops`, through `/manage-skill` |
| How a cluster is run | These three skills, through `/manage-skill` |
| A change to an ADR or `AGENTS.md` | A proposal to the user |
| A fact about one machine or person | Nowhere in the repository |

Propose the set to the user, and hand the approved edits to a worker as an assignment. Name the windows that
did not answer.

## At a seam

After a round of merges, bring the ledger up to date, then end the reply with what a compaction must keep:
the assignments, the open waits, the approved but unmerged queue, and what is with the user.

## AI Modification Scope

This skill writes its ledger under `tmp/`, and does to GitHub only what the user approved here: the pushes, the draft PRs with
their label and Development link, a changed base, the review comments, and what an approved queue names, which is taking those PRs out of draft, merging them, attaching the sync label and removing it again, closing those issues, and reopening one a keyword
closed too early. It edits no tracked file: changes to documents and skills are assigned to a worker.

## Checklist

- [ ] The ledger matches GitHub and the live windows.
- [ ] No free worker is left without an assignment or a recorded wait.
- [ ] Everything reserved for the user was answered by the user, and returned in their own words with the date.
- [ ] Every plan approved here met none of the conditions, and is recorded as the lead's.
- [ ] Every push was confirmed here for the exact commit it sent.
- [ ] Every merged PR passed the checks and was in an approved queue.
- [ ] Windows waiting on a merge were told.
