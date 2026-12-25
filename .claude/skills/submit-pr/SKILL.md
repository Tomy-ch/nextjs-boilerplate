---
name: submit-pr
usage-class: frequent
description: Push the current feature branch to `origin` and create or update its GitHub pull request. Detects whether a PR already exists for the current branch via `gh pr view` and automatically chooses between "create" and "update", then merges the up-to-date base branch into the current branch before anything is reviewed or pushed, so the local review and CI both judge the state that will actually land. The PR body is filled from `.github/pull_request_template.md` (sections `概要` / `変更内容` / `動作確認方法`) using the commit history and diff. Title and body are written in Japanese per `CLAUDE.md`. The skill confirms with the user before any push, with the exact wording required by `CLAUDE.md` for the update path.
---

# Submit PR

This skill pushes the current branch to `origin` and ensures a GitHub pull request exists for it. It handles two cases automatically:

- **Create**: no PR exists for the current branch → push (with `-u` if no upstream) and open a new PR.
- **Update**: an open PR already exists → confirm with the user, then push (the PR's diff auto-updates).

Before either, it brings the base branch into the current branch so that what gets reviewed and pushed is the state that will actually land.

The PR body is filled from `.github/pull_request_template.md`. The skill never auto-pushes, never overwrites an existing PR's title/body, and never force-pushes.

A Japanese reference translation of this skill is available at `SKILL.ja.md` in the same directory (not loaded as a skill; for human reference only).

## Preconditions

- `gh` CLI is installed and authenticated (`gh auth status` succeeds).
- Current branch is not a protected branch (`production` / `develop` / `staging` / `release/*` / `hotfix/*`).
- Working tree is clean. If there are uncommitted changes, the skill aborts and suggests running `/commit` first.

## When another window publishes

In an agent cluster the lead pushes and opens the PR, because the user answers there and an approval does not
travel between windows (ADR [0073](../../../docs/adr/0073-claude-skills-operations.md), *Answers collected in another session*). This section applies to a worker
whose launch line delegates to a lead (`/join-agent-cluster`), and to the lead that receives its handoff. Every other
session skips it.

It is a standing division of work, not a way around a refusal: when something is denied or blocked in either
window, return it to the user instead of trying it in the other.

| Steps | Window | What changes |
| --- | --- | --- |
| 0–5 | Worker | The questions of Steps 1 and 3 are choices, so they go through the lead. Write the title and the body to files under `tmp/`, then send the handoff below |
| 6–10 | Lead | Each question is asked in the lead's window at the moment of the action. A new PR is opened as a draft |
| 11 | Worker | Runs in its own worktree once the lead reports the result |

```text
#<番号>（worker<N>）: push 待ち head <SHA>
worktree: <パス> / branch: <名前> / base: <名前> / PR: <番号 | 新規>
commit: <SHA と件名の一覧。base の取り込みを含むなら、そう書く>
title・body: <ファイルの絶対パス。新規のときだけ>
issue: <URL（この PR で完了。link する） | 無し>
baseline-retake: <要る | 要らない>（理由）
hook: <通す | --no-verify（/resolve-merge の取り込みだけの push）>
```

**After sending it, the worker stops editing, committing and running tests** until the answer arrives: the
pre-push hook runs in that worktree and would judge a half-made change. When only the Development link is missing,
send the same handoff with 「push 無し（link のみ）」 in its first line; the lead then skips steps 1 and 3.

The lead then:

1. Checks that the worktree is at that SHA and clean, and, for an existing PR, that its head is an ancestor of it:

   ```sh
   git -C <worktree> rev-parse HEAD
   git -C <worktree> status --porcelain
   git -C <worktree> fetch origin <branch> && git -C <worktree> merge-base --is-ancestor FETCH_HEAD <SHA>
   ```

2. Asks Step 6's confirmation, one question per PR, showing everything that step shows: the handoff supplies
   the commits, the issue, and for a new PR the title and the body.
   Drop the option that opens it as ready: leaving draft is approved with the merge queue.
3. Pushes exactly that commit, then creates the PR when it is new. Write the SHA out: in zsh, `$SHA:refs` loses its `:r` to a
   variable modifier, and the push fails. Add `--no-verify` only when the handoff's `hook` says so, and
   `--label baseline-retake` only when the user approved it.

   ```sh
   git -C <worktree> push origin "<SHA>:refs/heads/<branch>"
   gh pr create --draft --head <branch> --base <base> --title "<title>" --body-file <body>
   ```

4. Carries on with Steps 8 to 10. Step 3 already settled the local reviews, so Step 10 offers only the rest.
5. Answers the worker whatever happened, one word for each thing the handoff asked for, and the reason for each that was not done:
   the user's answer, or the output of what failed. A worker that hears nothing stays stopped.

   ```text
   #<番号>: <push 済 <SHA> | push せず> / <PR #<番号> | PR 無し> / <link 済 | link せず | link 対象なし>（しなかったものの理由）
   ```

**The answer covers that SHA, once.** After another commit, a failed push, or a compaction or restart of the lead's
window, read the branch's head on `origin` first. If the SHA is not there, ask again.

On any answer the worker may edit again, and what was not done goes into a new handoff once its reason is settled. On
「push 済」 it points the upstream at its own branch, since a branch cut from the
base still tracks the protected one, and stamps a PR that was opened:

```sh
git branch -u origin/<branch>
.agents/closed-loop/marks.sh prOpenedAt
```

## Step 0. Pre-flight Checks

Run in parallel:

```sh
git rev-parse --abbrev-ref HEAD                          # current branch
git status --porcelain                                   # working-tree state
git rev-parse --verify '@{u}' 2>/dev/null                # upstream existence
git log '@{u}'..HEAD --oneline 2>/dev/null               # unpushed commits (if upstream)
gh auth status
```

Bail out if any of the following:

- Branch matches `^(production|develop|staging|release/.+|hotfix/.+)$` → tell the user to switch to a feature branch.
- `git status --porcelain` is non-empty → tell the user to run `/commit` (or stash) first.
- `gh auth status` fails → tell the user to run `gh auth login`.

These checks come first because the later steps depend on them: a merge cannot run against a dirty tree, and nothing should operate on a protected branch.

The four valid working states going into Step 1:

| Upstream | Unpushed commits | Meaning |
| --- | --- | --- |
| none | n/a | First push case |
| set | > 0 | Subsequent push case |
| set | 0 | Nothing to push; PR may still need to be created |
| set | 0 + PR open | Nothing to do (decided at the end of Step 2, because the merge can change the count) |

## Step 1. Detect Existing PR and Base Branch

```sh
gh pr view --json number,state,baseRefName,headRefName,url,title,body 2>/dev/null
make -s base-branch
```

Branch on the result:

- **PR exists and state is `OPEN`** → "update" path. Base branch is fixed (`baseRefName` from the result). The PR's own base is what the pull request is already merging into; nothing may re-resolve it.
- **PR exists but state is `MERGED` / `CLOSED`** → ask the user via `AskUserQuestion`:
  - Question: 「このブランチには `<state>` 状態の PR #N があります。新規 PR を作成しますか？」
  - Options: 「新規 PR を作成する」 / 「キャンセル」
- **No PR exists** → "create" path. The base is the branch `make base-branch` resolves: the latest release line, read from `origin`'s live state. Do not use `gh repo view --json defaultBranchRef` — the GitHub default branch can lag behind the current release line, and a PR opened against it targets a generation-old base.

If `make base-branch` fails, stop and report it rather than guessing a base; opening a pull request against the wrong branch is not something the user can undo by editing the PR.

For the "create" path, confirm the resolved base via `AskUserQuestion` — a backport or a deliberate hotfix target is the case the resolver cannot know about:

- Question: 「ベースブランチをこれで作成しますか？」
- Options: 「`<resolved-base>` を使う」 / 「別のブランチを指定する」

**This confirmation is always asked**, even when an invoking skill passes a base: the base is resolved from `origin`'s live state and can move after the user answered, so it fails [0073](../../../docs/adr/0073-claude-skills-operations.md)'s no-drift condition. A base the invoking skill passes is offered as the recommended option.

The base branch has to be decided here because the next step merges it.

## Step 2. Sync with the Base Branch

Bring `<base>` — the branch decided in Step 1 — into the current branch, so the review, the pre-push hook, and CI all judge the state that will actually land.

```sh
git fetch origin --prune
git merge origin/<base> --no-edit
```

**Never check out or push the base branch.** `release/**` and the other protected branches are push-forbidden by `CLAUDE.md`; merging `origin/<base>` updates the current branch only, which is all this step needs. `git fetch` is what "updating the base" means here — it refreshes the remote-tracking ref.

Handle the outcomes:

- **Already up to date** → say so and continue. Do not create an empty commit.
- **Merge succeeded** → report how many commits came in. The resulting merge commit is part of what gets pushed at Step 7, so re-read the unpushed commit count after this step rather than reusing Step 0's.
- **Conflict** → **stop here and hand it to the user.** This skill never resolves conflicts itself. Print the conflicting paths and:

  > ベースの取り込みでコンフリクトしました。`/resolve-merge` が機械的に解けるクラス（生成物・lockfile・pin・追記専用のレジストリ）を解決し、残りを返します。確定してから改めて `/submit-pr` を実行してください。

  **Leave the working tree in its merging state** and do not offer `git merge --abort` — that tree is
  `resolve-merge`'s input, and discarding it throws away the classification it is about to do.

Now apply the early exits that depend on the post-merge commit count:

- "update" path with 0 unpushed commits → print the existing PR URL and stop unless the PR
  fulfills its originating issue and the Development link is missing. For that link-only operation,
  use the confirmation in Step 6, then go directly to the link procedure in Step 8.
- "create" path with 0 unpushed commits but the remote branch exists → continue (we will create a PR for whatever is already on the remote).

## Step 3. Pre-push Local Review Gate (confirm)

With the base merged in and **before composing anything or pushing**, ask whether to run a local review. Reviewing belongs before the change leaves the machine, and this is the one place both review skills are shown together: neither offers the other, so a step that names only one is a step through which the other is silently forgotten. Do NOT auto-run either of them.

**`/settle-comments` is not on this list and is not asked about here.** It is the last step of implementing, not a review whose return gets estimated (`AGENTS.md`, *Task Execution Protocol*). If it has not run on this change, the change is unfinished: say so and run it, rather than offering it as an option.

| Skill | Subject | Typical return |
| --- | --- | --- |
| `/impl-review` | the change itself — correctness / security / architecture / cohesion / runtime gap | High when `src/**` behavior moved, a request-time seam or a kernel boundary was touched |
| `/test-review` | the tests that pin the change down | High when tests were written or rewritten; low when the diff left them untouched |

**Price each one from the diff rather than listing both unpriced.** 「両方とも回しますか」 hands the cost back to the user with no estimate, which is what `AGENTS.md`'s Review Phase Protocol forbids: say which pass you expect to pay off, which you expect to return nothing, and why.

Placing it after Step 2 is deliberate — reviewing the pre-merge state would judge a tree that never reaches CI.

`AskUserQuestion`:

- Question: 「push 前にローカルレビューを実行しますか？（実装者とは別モデルの独立・敵対レビュー。見込みは上表のとおり）」
- Options (multi-select; state the estimate for each on the option):
  - 「`/impl-review` を実行する（submit-pr はキャンセル）」
  - 「`/test-review` を実行する（submit-pr はキャンセル）」
  - 「実行済み / 不要（このまま進める）」 — continue to Step 4.
  - 「キャンセル」 — abort.

**On any review choice, cancel submit-pr and guide the user to review — do NOT chain a review skill inline and do NOT try to resume this run.** Print the chosen skills in the order they should run:

> submit-pr をキャンセルします。<選ばれたスキル> を実行し、指摘を修正してから `/commit` で確定し、改めて `/submit-pr` を実行してください。（clean tree でないと push できないため、レビュー修正の commit を先に済ませる必要があります。次回はこの Step 3 で「実行済み」を選べばそのまま進みます。ベースの取り込みは済んでいるので、次回の Step 2 は「Already up to date」で通ります。）

Why a clean cancel rather than a pause-and-resume: a local review commonly produces fixes, which must be committed *before* submit-pr can run at all (the clean-tree precondition in Step 0, and the push in Step 7). Since the working tree will change anyway, there is nothing to "resume" — the next `/submit-pr` is a fresh, cheap run that flows straight through once the fixes are committed.

**Depth by change type** — scale the recommendation to what the diff touches, on the scale *Depth by change type* under Step 10 defines; the same scale drives both asks.

**When an invoking skill passes the answer** ([0073](../../../docs/adr/0073-claude-skills-operations.md)): this gate is pre-answered by the user's verbatim answer, earlier in the same run, on which of the two reviews to run for this change — once the ones they chose have run, proceed as 「実行済み / 不要」. An invoking skill's own estimate, or a review it ran without asking, is not that answer: ask.

## Step 4. Gather Context and Read Template

Collect the inputs needed to compose title and body. `<base>` is the base branch decided in Step 1.

```sh
git log <base>..HEAD --pretty=format:'%h %s'                # commit titles
git log <base>..HEAD --pretty=format:'%h%n%s%n%b%n---'      # commit titles + bodies
git diff <base>...HEAD --shortstat                          # diff summary
git diff <base>...HEAD --name-only                          # changed files
```

Read `.github/pull_request_template.md` and identify sections by `#` / `##` headers. The current template defines:

- `# 概要`
- `## 変更内容`
- `## 動作確認方法`

Strip the HTML comment placeholders. If the template is absent, fall back to the same three-section structure inline.

## Step 5. Compose Title and Body

### Title

- Derive from the most significant change. Single-commit PR → use that commit's title (strip the leading `<Prefix>:` only if redundant). Multi-commit PR → summarize the overall intent in Japanese.
- ≤ 70 characters.
- If the branch name embeds an issue number (`feature/1234-...`, `bugfix/5678-...`), include `#1234` in the title naturally.
- For the "update" path: keep the existing PR title unchanged unless the user explicitly asks to change it.

### Body

Fill each template section in Japanese:

- **概要**: 1–3 sentences summarizing the PR's intent. Use commit messages as the primary source.
- **変更内容**: Bullet list grouped by area (API / DB / 内部ロジック / テスト / ドキュメント など). Reference changed files and commit titles. Group meaningfully — do not paste a raw file list. A merge commit produced by Step 2 is not a change of this PR; do not list it.
- **動作確認方法**: Concrete verification steps. Adapt to what actually changed: `pnpm dev` plus the screens to open for UI changes, `pnpm build` when the change can break the production build, `pnpm lint:ci` / `pnpm typecheck` for the rest.

Use `Refs #N` for an issue mentioned in the body. For a PR that fulfills its originating issue,
establish completion from the issue's acceptance conditions and verification results. Use the exact
issue URL as input to the Development link in Step 8. A branch name or a body reference establishes
neither completion nor a Development link.

## Step 6. Confirm with the User

Local review was already decided at Step 3 — do not ask again here.

**Never pre-answered.** This confirmation (both paths, the label question included) and the push it gates are taken at the moment of the action, whatever an invoking skill passes — a push is a commercial action, and the update path's wording is required by `AGENTS.md` ([0073](../../../docs/adr/0073-claude-skills-operations.md)).

Display the resolved title, base branch, push command, and full body. If Step 2 merged anything, say so, so the user knows the push includes a merge commit.
For either path, show the exact issue URL and the proposed Development link in the same confirmation
when the PR fulfills that issue. Disclose any automatic closure that merging into the default branch
would cause.

### Create path

`AskUserQuestion`:

- Question: 「以下の内容で PR を作成しますか？」
- Options:
  - 「この内容で作成する」
  - 「draft で作成する」
  - 「title / body を修正したい」
  - 「キャンセル」

If the user chooses "修正したい", collect free-text feedback, regenerate the relevant section, and re-confirm.

#### Offer the `baseline-retake` label when the diff changes rendering

Judge from the diff whether the change can alter how a story renders — a `.tsx` under `src/components/**` or a feature's `ui/`, a design token, a Tailwind class, a new or renamed story. When it can, ask in the same confirmation round:

- Question: 「見た目が変わる変更ですか？（`baseline-retake` ラベルを付けて PR を作成します）」
- Options: 「付ける」 / 「付けない」

Attach it with `gh pr create --label baseline-retake`. The label is a condition the retake workflow reads, not its trigger, so attaching it up front spares anyone waiting for the comparison run to label it afterwards. When and how the retake runs is owned by `.github/workflows/baseline-retake.yaml` and `vrt/README.md`.

Do NOT present this as approving the visual change. The retake only turns the diff into a reviewable image diff; the user still has to look at the store's compare view before approving the PR. Say that when reporting at Step 9.

### Update path

Display the unpushed commit list and diff summary. Then ask with the wording required by `CLAUDE.md`:

- Question: 「変更はローカルにコミット済みです。これらの変更をプルリクエストにプッシュしますか？」
- Options: 「push する」 / 「キャンセル」

### Link-only path for an existing PR

When no push is needed, show the PR URL, originating issue URL, and any automatic closure that
merging into the default branch would cause. Ask the user to confirm linking those two. Once
confirmed, continue at Step 8's link procedure.

## Step 7. Push

After the pull request exists, stamp the boundary this step crossed: `.agents/closed-loop/marks.sh prOpenedAt`.

```sh
# First push (no upstream)
git push -u origin <branch>

# Subsequent push
git push
```

A branch cut from `origin/release/*` (the merged-PR recovery flow in `commit`) has its upstream pointing at that **protected** base, so a bare `git push` would target the protected branch. Always do the first push with the explicit refspec `git push -u origin <branch>` to repoint the upstream at the feature branch; only after that is a bare `git push` safe.

Never use `--force` or `--force-with-lease` unless the user has explicitly requested it.

On push failure (non-fast-forward, permission denied, network error, etc.), report the error verbatim to the user and stop. Do not attempt automatic recovery.

### The pre-push hook is the verification step — do not pre-empt it

`pre-push` runs the heavy gates (`pnpm typecheck` / `make test-full` / `make secret-scan`) through lefthook. Let the hook make that call.

Do **not** run `pnpm lint:ci` / `make test-full` by hand before pushing to "make sure" — with several windows open that is minutes of saturated host to rediscover what CI runs identically, and the saturation itself makes unrelated gates fail (`repo-ops` §7). **Pushing *is* the verification step.**

**When the hook fails for a reason outside this change** — an uncommitted file another session is mid-edit on, two Vitest runs colliding over the same `coverage/` directory, a tool missing from `PATH` — the failure is not about the change being pushed. `repo-ops` §7 covers the `--no-verify` carve-out and its conditions. Report which gate failed and why it is outside the change, and let the user decide; never take the carve-out silently.

## Step 8. Create or Update the PR

### Create the PR

```sh
gh pr create \
  --base "<base-branch>" \
  --title "<title>" \
  --body "$(cat <<'EOF'
<body>
EOF
)" [--draft] [--label baseline-retake]
```

### Update the PR

Step 7's push already updated the PR's diff. Do NOT touch the PR's title or body by default.

Only if the user explicitly asked to update them, run:

```sh
gh pr edit <number> [--title "<new-title>"] [--body "$(cat <<'EOF'
<new-body>
EOF
)"]
```

### Link a PR that fulfills its originating issue

After creating or updating the PR, use its GitHub **Development** sidebar to link the approved
originating issue if it is not already linked. Verify the exact issue URL with:

```sh
gh pr view <pr> --json closingIssuesReferences --jq '.closingIssuesReferences[].url'
```

If a PR opens while acceptance checks are pending, return to this step once the conditions are met
and before merging. When only the link is pending on an existing PR, apply Step 6's confirmation to
the link and skip the push if there are no new commits. If the link cannot be created or verified,
report it as pending with both URLs.

## Step 9. Report

Print the PR URL and a brief summary in Japanese.

For the create path:

```text
PR を作成しました: <url>
ベース: <base-branch>
タイトル: <title>
コミット数: N
```

For the update path:

```text
PR を更新しました: <url>
追加コミット数: N
```

If Step 2 merged the base in, add one line stating how many commits were taken in.

## Step 10. Post-PR Review (confirm)

After the PR URL is reported, **always ask the user whether to run a review** — do not skip this, and do not auto-run a review. Use `AskUserQuestion`:

- Question: 「PR を作成/更新しました。コードレビューを実行しますか？」
- Options (offer the ones that apply):
  - 「`/impl-review` を実行」 — local diff, different-model adversarial review of the change itself (strong on auth / IDOR / boundary / runtime gaps that mocked tests miss); posts its surviving findings as inline PR comments by default (`--no-comment` to suppress)
  - 「`/test-review` を実行」 — the tests that pin the change down; a separate skill with its own subject
  - 「`/code-review <PR#>` を実行」 — PR-based review (can post inline comments with `--comment`)
  - 「ultrareview を案内」 — cloud multi-agent review; **user-triggered and billed**, so the skill cannot launch it — only surface the command for the user to run
  - 「レビューしない」

**When an invoking skill passes the answer**: this question is still asked. The answer that pre-answers Step 3 chose between the two local reviews; this question also offers `/code-review` and ultrareview, which that answer never saw.

### Depth by change type

Scale the recommended depth to what changed (if a full source review is 10):

- **Behavior-affecting code** (`.ts` / `.tsx` under `src/**`, Server Actions, Route Handlers, `adapters`) → full depth (10); recommend a review by default.
- **Docs / tooling-dominant changes** (`docs/**`, `*.md`, `.claude/**`, `AGENTS.md`, CI configuration — nothing that changes production behavior) → shallower is acceptable (~7–8/10). Still ask, but note the lower ROI so the user can decide quickly.

Judge the dominant nature of the diff (changed file paths / commit prefixes) to pick the default recommendation, but the user's choice always wins.

## Step 11. Clean up the development network

After a successful PR creation or update, make `make ai-dev-tools-network-clean` the final local action in the PR's worktree. Skip this step for a link-only operation. If the target reports a failure, report it alongside the published PR URL. The next Compose run recreates the network when needed, including during CI follow-up fixes.

## Constraints

- ❌ Push to protected branches (`production` / `develop` / `staging` / `release/*` / `hotfix/*`)
- ❌ Check out a protected branch to update it — merge `origin/<base>` into the current branch instead
- ❌ Resolve a base-merge conflict here, or discard the merging tree (hand it to the user and stop; `resolve-merge` owns the mechanical classes)
- ❌ `git push --force` / `--force-with-lease` (only with explicit user instruction)
- ❌ Auto-update an existing PR's title or body (only on explicit user request)
- ❌ Push while the working tree has uncommitted changes
- ❌ Create a PR without user confirmation
- ❌ Push to an existing PR branch without re-confirming with the exact wording required by `CLAUDE.md`
- ✅ Merge the base branch in before reviewing and pushing
- ✅ Use `.github/pull_request_template.md` as the body skeleton
- ✅ Japanese title and body
- ✅ HEREDOC for the body when calling `gh pr create` / `gh pr edit`
- ✅ Detect issue number from branch name and surface it in title / body
- ✅ Offer the `baseline-retake` label at creation when the diff can change how a story renders
- ❌ Present the `baseline-retake` label as approving the visual change (it only makes the diff reviewable)

## Checklist

Before reporting completion, confirm:

- [ ] Current branch is not a protected branch
- [ ] Working tree was clean before the push
- [ ] `gh auth status` passed
- [ ] The base was merged in at Step 2 (or reported "Already up to date"); no protected branch was checked out or pushed
- [ ] PR template was read and reflected in the body
- [ ] Title and body are Japanese
- [ ] Title ≤ 70 characters
- [ ] Step 3 asked whether to run the two local reviews before the push, with their estimated return (and cancelled with guidance when a review was chosen) — or took the user's same-run answer an invoking skill passed verbatim
- [ ] User confirmation was obtained before the push (mandatory for update path per `CLAUDE.md`)
- [ ] For a diff that can change how a story renders, asked whether to attach `baseline-retake`, saying it is not an approval
- [ ] For a PR that fulfills its originating issue, the Development link was verified or reported as pending
- [ ] PR URL was reported to the user
- [ ] (Required) After creating or updating the PR, asked whether to run a review, scaled by change type
- [ ] No `--force` was used
