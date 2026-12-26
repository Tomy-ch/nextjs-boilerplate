# What is specific to this repository (cluster)

The three cluster skills and their common references point here by section name. A section with nothing to add says `無し`.
The rules themselves stay with the documents that own them; this file only says which command, path or document plays each
part here.

## Names

| What | Here |
| --- | --- |
| Abbreviation in window names | A short form of the repository's own name. Use the one the live windows already carry; when there is none, ask the owner |
| Command that returns the live release line | `make -s base-branch`. It runs through `node_modules`, so install the dependencies first. GitHub's default branch and the local `origin/HEAD` can lag behind |
| Protected branch patterns | `.github/settings/rulesets/` |
| Rulesets | The declaration of each protected branch in that directory: an up-to-date branch is required, every review thread has to be resolved, a push dismisses approvals. The live ruleset can differ, so read it before the first merge of a session: `gh api "repos/{owner}/{repo}/rules/branches/<line>"`. When it asks for an approving review, the owner arranges one |
| Commit message check | `commitlint.config.ts` |

## AGENTS.md sections

| Name in the common files | Here |
| --- | --- |
| *Where you may stop* | *Where You May Stop* |
| *Stop points* | *The stopping points* |
| *Trip-wires* | *The trip wires* |
| *Everything else* | *Everywhere else* |
| *What to recommend* | `docs/rules.md`, its *Workflow and Agents* section |
| *Review arrangement* | *Review Phase Protocol* |
| *A response to review is itself unreviewed* | *The response to a review is itself unreviewed* |
| *Commands to use* | *Recommended Commands* |
| *Git conventions* | *Git Rules* |
| *Language* | *Language Rules* |
| *Protected documents* | *Protected Documentation*, and *Agent configuration file protection* |

## Workspace

- No location is declared. Recommend what `git worktree list` shows is already in use, and ask the owner once per cluster.
- In every new worktree, the lead's own included, run `pnpm install --frozen-lockfile`. `node_modules` is not shared.
- **Ports.** Give each worker its own range in the ledger and the first brief. `AGENTS.md` *Working in a git worktree* names what
  takes an explicit port. Check that a port is free with `lsof -nP -iTCP:<port> -sTCP:LISTEN` before handing it out.
- Removing a worktree (step 4 of `/cluster-bootstrap` §4). Show the owner the list and wait for the answer. Remove only the
  worktrees the answer names, and ask again when the list changes. The local branch stays.

  ```sh
  git -C <worktree> status --short --ignored
  gh pr view <PR> --json state,headRefOid
  git -C <worktree> fetch origin "pull/<PR>/head"
  git -C <worktree> merge-base --is-ancestor HEAD <headRefOid> && echo contained
  git worktree remove "<worktree>"
  ```

  - Remove it only when the PR is merged and the output is `contained`. For a branch with no PR,
    `git -C <worktree> log --oneline "origin/<line>..HEAD"` has to be empty.
  - A refusal that says 「containing submodules」 comes from an initialized `baseline/images`, and only `--force` passes it. See
    that the three commands below print nothing, then ask the owner to approve `--force` for that worktree by name.

    ```sh
    git -C <worktree>/baseline/images status --short
    git -C <worktree>/baseline/images log --oneline HEAD --branches --not --remotes
    git -C <worktree>/baseline/images stash list
    ```

## Checks and load

- **Checks run on CI's machines, as `/cluster-worker` §6 says. Where a line below is stricter than §6, the line below holds.**
  Every worker shares this one machine, so a check that is light in one window multiplies by the number of workers.
- Call make targets as `make ai-<target>`, except those `AGENTS.md` lists as printing their answer. On failure, read the log that the last line names.
- **Do not run lint, type checks or tests locally.** The one exception is `/test-review` Step 5, the run that proves an added case
  fails, because CI cannot stand in for it. CI owns the rest
  (`docs/playbook.md`, *Do not pre-run the gates*). Say in the PR which ones were left to CI.
- **Every commit and every push goes through the hooks**, including the lead's push of a worker's branch, which goes out from
  the worktree whose HEAD it is. The hooks hold only what is too late to catch after the push (ADR 0070), and the one secret
  scan they hold is `make ai-secret-scan`. `/commit` does not pass `--no-verify` here, whatever a shared file says of it.
- The build of `/impl-review` Step 4-1 is read from CI for the same head. Build locally only to start the server that
  Step 4-2, or the runtime verification of `/impl-issue` Step 8, sends requests to. Build and start it with `APP_ENV=local`, as that Step 8 shows.
  A path that still cannot be reached is reported as unreached, with the reason; it is not a confirmed finding about the change.
- The heavy checks are `pnpm build`, `make ai-e2e`, `make ai-vrt` and `make ai-lighthouse`. `make load-status` shows the load of
  the machine.
- The rule for a cancelled sibling run: 無し. Editing a title or a body starts no check here.
- The declared required checks are in `.github/settings/rulesets/`.
- `python3` is not pinned here. Use `/usr/bin/python3`.
- SonarQube and the other scanners leave findings as review threads and comments while their checks pass. A thread left open
  blocks the merge.

## Serial resources

Things only one window may change at a time. They can merge without a conflict and still be stale. The lead writes the holder and the next in the ledger, and the next one takes
in the release line before it starts.

- What the generated, lockfile, baseline and append-only classes of the table in `/resolve-merge` list
- The `baseline/images` pointer: images retaken on both sides have to be retaken again after the first merge

## Rows added to the standing answers

These rules of `.claude/skills/cluster-bootstrap/references/stricter-rules.md` are turned on. ADR 0073, *Answers collected in
another session*, owns the reason.

| Rule turned on | What this repository adds |
| --- | --- |
| *Publishing* | `/submit-pr`, *When another window publishes*, has what the request and the publication carry besides the common form. The rule also covers what the lead does to an issue: filing one, a comment, a close, a reopen, an edit, a label, a move or a transfer. The kickoff and hand-off comments of `/impl-issue` stay with the worker |
| *Merge* | The list shown to the owner also names the issues to close, and any label the queue needs. See `.claude/skills/cluster-lead/references/local-merge.md` |
| *Choice of reviews* | Nothing |
| *Plans* | The lead may approve a plan that meets none of `/impl-issue`'s 「所有者へ上げる条件」. The worker checks the same list again when the approval arrives |
| *Delegation* | The text of the `委任` field is below. It ends with each assignment. The permission for the one hand-off comment is separate: it lasts until that comment is posted or the assignment is taken back. A /compact block written between `merge 済` and the comment says `委任: #<issue> への引き継ぎのコメント 1 回だけ` |
| *Unanswered questions* | Nothing |
| *Closing finished issues* | Nothing |

```text
この統括が「所有者の回答（日付）」として伝える私の答えに従ってよい（push、PR の作成と更新、merge、次に書くもの以外の投稿を除く）。担当する issue への着手と引き継ぎのコメントは、この窓が 1 回ずつ投稿してよい。引き継ぎは merge の後でよい。impl-issue の「所有者へ上げる条件」に当たらない計画は、統括の承認で着手してよい。この委任は 1 つの担当で終わる。
```

| Skill and step | Question | Handling in the cluster |
| --- | --- | --- |
| `/impl-issue`, confirming the modes | The modes | Stays with the owner, asked before the first brief of each assignment. The scope is `pr` |
| `/impl-issue`, runtime verification | A path that failed | Stays with the owner |
| `/commit`, the pre-flight checks | The current branch's PR is already merged | Stays with the owner |
| `/commit`, executing each commit | How to back out of a failure | Stays with the owner |
| `/settle-comments`, its verdicts | Applying each group | Stays with the owner. Do not pass `--apply`: it leaves the required TSDoc unwritten. Apply every group the owner approved, the written comments (著述) included |
| `/submit-pr`, detecting the PR and its base | The base of a new PR | Stays with the owner |
| `/submit-pr`, the review after the PR | The offer of a review | Stays with the owner |
| Any skill whose steps call `AskUserQuestion`, `/manage-skill`, `/canonicalize-doc`, `/tools-upgrade` and `/node-upgrade` included | Every question it asks | Stays with the owner, who answers in the lead's window, unless a row of this table answers it. A row of `/cluster-bootstrap` §2 answers it only when no row here is stricter, the skill itself accepts such an answer, and, for a standing answer, the first brief quotes the owner's words. The worker does not open the question. It sends the lead the question, every option with its description, the recommendation and its reason, and the work that waits, and goes on with the rest. The lead shows the owner all of it, leaving out no option: when there are more than four, the message lists them all first, and the owner still picks one, or, where the question allows several, any number. A free value is asked for as text. The worker starts only when the whole question has one answer |
| A new dependency, removing an element the user can see, a plain cross-repository link | The approval | The same, asked case by case when it comes up |
| A change that affects what a screen shows: layout, style, wording, a shared part | Whether it looks right | The owner looks at it and says it is right before the tests are written, or before the commit when there are none to write. Until then neither starts. When the look or the wording changes after that, the answer no longer holds for the changed part: it is shown again, and the tests and the commit that touch it wait for a new answer. The worker starts Storybook from its own worktree on a port no other window uses (`pnpm exec storybook dev -p <port>` with `APP_ENV=local`, in place of the fixed port of `pnpm storybook`, in Step 4 of `/new-feature` too), opens every affected story itself, then sends the lead one URL per story, what changed on each, and what should look the same. A change no story shows gets a story first, or the URL of the running screen when it cannot have one. The lead checks that the URLs answer before showing them. The server stays up until the owner has answered. A diff, a test or a baseline comparison does not stand in for this |
| Baseline images | `baseline-approve` | The owner looks at the pixels and attaches the label. Nobody else attaches it |
| Any skill, or none | A file outside `AGENTS.md` *AI Modification Scope* that no approved plan and no skill's declared scope covers | Stays with the owner |
| Any operation | It was denied or blocked in one window | Return it to the owner. The other window does not run it in its place |

Only the window's own permission confirmation is answered in the worker's window (`/cluster-worker` §4).

## Reviews

- The review skills take no `--codex-model` here, so do not pass it. The model and the effort come from the owner's answer, which the lead relays. The rest of what the
  common files say about Codex applies.
- The worker that owns the change runs Codex on it, one run at a time, after the owner has chosen the reviews. Commit first, and unpack that SHA with `git archive`
  into an empty directory outside the worktree. Give Codex that tree, the diff, and the lens definitions of the review skill in full. Before sending, scan the input for
  secrets, and every commit that is not on `origin` yet, because the tree carries them even when the diff does not:
  `gitleaks git --no-banner --log-opts="HEAD --not --remotes=origin" .` Then run `codex exec` from the worktree with the model and the effort stated, `--sandbox read-only`, `--skip-git-repo-check`, `-C <the tree>` and
  `-o tmp/codex/<name>.md`. Record the SHA, the model and the effort with the result. When Codex cannot run, tell the lead; never record another model's review as its.
- The boundaries that make a change `高` are the request-time seams of `/impl-issue` Step 8, authentication, and what a required
  check decides.
- The test policy is `docs/testing-conventions.md`.
- Run `/impl-review` with `--no-comment`. When the owner wants the findings on the PR, the lead posts them as
  `.claude/skills/cluster-lead/references/local-merge.md` says.
- The checks `/manage-skill` owns are in its Step 6. They are lint, so leave them to CI.

## Checks on the stacked tree

無し. An up-to-date branch is required, so CI checks each PR on the tree that will land.

## Lines added to the merge report

Always add these lines.

```text
実行の記録: <PR に記載 | 該当無し（/impl-issue を使わない担当だけ）>
実行時の確認: <確かめた経路 | 対象外の理由 | 到達できない経路>
ベースライン画像: <動いていない | 動いた、baseline-approve <済み | 待ち>>
文書への回収: <書いた先 | 無し>
```

## Steps added to the cleanup

- Stop every server this window started. `/repo-ops` §9 finds the forgotten ones.
- `make ai-review-clean` removes the review worktrees made from this one.
- `make ai-dev-tools-network-clean` removes this worktree's docker network. It needs `node_modules`.
- Leave the docker images: they are pulled by digest and every worktree shares them. `docker-compose.dev-tools.yml` makes no named volume.

## Stamp after the merge

```sh
.agents/closed-loop/marks.sh mergedAt 2>/dev/null || true
```

Stamp once per PR, in the window that opened it. A window that was cleared or replaced after the PR was opened does not stamp.

## Owner's manual steps

- Attaching `baseline-approve`, and an approving review on GitHub.
- Tags, releases and promotion (ADR 0069), and applying repository settings.
- Edits of `AGENTS.md`, an ADR and `.claude/settings.json`. Prepare a patch under `tmp/`, check it with `git apply --check`, and
  give the owner one short line to run.

## Promotion

- Promotion, tags and releases stay with the owner. The lead prepares what they need and runs none of them.
- From the moment the owner starts a release until they say it is done, merge nothing more into that line. The owner's word is the
  only sign that one is running.
- After a PR moves to another line, every required check has to be green before `merge 可` is sent again.
- When a new line is cut, which open PRs move to it is the owner's decision for each PR. How a PR moves is in
  `.claude/skills/cluster-lead/references/local-merge.md`.

## Environment

無し

## Files to regenerate

The table in `/resolve-merge` says how each class is rebuilt. Take in the release line with `make base-merge`.

## Public-text patterns

| Forbidden | Pattern to search with | Where it applies | Exempt | Why |
| --- | --- | --- | --- | --- |
| The role word for the lead | `統括` | The text of PRs, issues and commits; added lines | The cluster skills, the skills that point to them, and their PRs | A reader of the repository cannot resolve it |
| The name of a worker | `worker[0-9]` | The text of PRs, issues and commits; added lines | The same | The same. The bare word also means a service worker, so it is not searched for |

## Local files

| File | Contents |
| --- | --- |
| `.claude/skills/cluster-lead/references/local-merge.md` | what the lead adds to the merge queue: checks, the update label, retargeting |
| `.claude/skills/cluster-worker/references/local-checks.md` | what a worker does between the PR and the `merge 可` report |
