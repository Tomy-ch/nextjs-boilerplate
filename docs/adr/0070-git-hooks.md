# Git Hook Policy

This project adopts **lefthook** as the framework for automatic checks in local development.
The role of hooks is to **stop what is too late to stop after the push**. Every other check belongs to CI, which is the authority.

## Status

Accepted

## Rationale / Purpose

- Stop an irreversible accident — a pushed secret, a workflow that GitHub runs as soon as it arrives — before it leaves the machine
- Keep committing and pushing fast enough that nobody has a reason to skip the hooks
- Make a configuration file (`.lefthook.yaml`) the SSOT for hook behavior, avoiding direct writes to `.git/hooks/` and scattered individual shell scripts
- Make it possible to inherit a state where these checks run from the start

## Tool Adopted

[lefthook](https://github.com/evilmartians/lefthook) is adopted.

It is installed as an npm devDependency (`pnpm add -D lefthook`). The version is an exact pin (treated as a core dev tool under [0004](0004-library-management.md)).

### Why lefthook

| Aspect | lefthook | husky |
| --- | --- | --- |
| Configuration | One YAML file | A set of shell script files |
| Parallel execution | Supported out of the box with `parallel: true` | Implement it yourself |
| Distribution | A single binary bundled in the npm package | Node scripts |
| Startup cost | Fast, implemented in Go | shell + node |

lefthook is chosen for consolidated configuration and startup cost. The symlinks into `.git/hooks/` are placed with `pnpm exec lefthook install`, making the placement itself reproducible too.

## Division of Responsibilities by Hook Stage

| Stage | Purpose | Expected processing | Speed target |
| --- | --- | --- | --- |
| commit-msg | "Do not stack off-convention commit messages" | commitlint (validates the 11 prefixes of [0069](0069-git-workflow.md)) | < 5 s |
| pre-push | "Do not push what cannot be taken back" | On every push, the secret scan (`make secret-scan` = the commits about to be pushed, for every ref in the push). When the push touches the files they check, the checks that keep a workflow safe to run: pinned actions (`make actions-pin-check`), pinned images (`make images-pin-check`), the egress allowlist (`make egress-check`), and no secret in a PR comment (`make actions-comment-secret-lint`) | < 5 s |
| post-checkout / post-merge | "Do not leave the baseline images' actual content behind what they point at" | Submodule sync (`make baseline-sync`), on every switch and pull | < 1 s |
| post-commit | "Make it possible to say later when the implementation took shape" | A timestamp in the development window ([0081](0081-development-window-as-feedback-unit.md)). It only writes one line to the untracked `tmp/` | < 0.1 s |
| (CI) | Authoritative checks | lint / types / test / build / e2e, etc. | No constraint |

- **There is no pre-commit stage.** At commit time nothing has left the machine, and whatever a check would find there can still be fixed by a later commit
- **What decides whether a check belongs in a hook is one question: is it too late once CI reports it?** Lint, type checks, tests and the reconciliation of generated artifacts are not — a later commit fixes them, and the merge waits for CI. Running them in a hook as well spends the same time twice, and on a machine several sessions share, the duplicate run itself makes checks fail for reasons unrelated to the change
- **commitlint stays because CI has no counterpart.** Rewriting a subject that is already pushed needs a history rewrite, which this repository forbids
- **The workflow checks stay because GitHub runs the pushed version of a workflow at once.** By the time CI reports an unpinned action, a job without an egress allowlist, or a secret that reaches a PR comment, that workflow has already run
- **zizmor, actionlint and shellcheck stay in CI.** What they find in a pushed workflow does harm only when a further input reaches it, and the merge waits for them
- The pre-push commands run in parallel with `parallel: true`. They are independent of each other
- **The reason the secret scan sits in pre-push** is that once a secret is pushed it becomes an irreversible accident — it "remains on the remote". That **"the range of commits being sent" is settled only at this stage** is also a basis for choosing pre-push. At commit time it is not yet decided whether that commit will eventually be pushed or erased by a later commit (how the scan target is decided is itself owned by [0054](0054-security-operations.md))
- **The dependency vulnerability scan (`make trivy-fs`) is not connected to hooks**. Hooks may carry only checks that "the person involved can resolve on the spot, and whose result is decided together with the change". Dependency vulnerabilities meet neither (they cannot be resolved while waiting on upstream, and their result changes merely because a CVE is published), so reporting is held by PR comments and blocking by the promotion gate (the full judgment is in [0054](0054-security-operations.md))
- The speed target is judged by **steady-state measurements**. Each tool's cold start exceeds the target only the first time, and the target is not loosened on that account

### Design Principles

- **post-checkout / post-merge are not checks.** They do not stop breakage; they only align content git does not move with what the branch records. They are given no room to fail — in a working tree that has not taken it in they do nothing, leaving it to the capture prerequisite check, which points it out by name
- **post-commit is not a check either.** It only records and stops nothing. **A stage boundary exists only on the side that has crossed it**, so the boundary called a commit is stamped here ([0081](0081-development-window-as-feedback-unit.md)). It checks for existence so that it holds in a checkout without the script — the template after stripping — and **always exits successfully**. A failed timestamp is never allowed to stop the work
- **CI is the authority**. Passing the hooks says only that nothing irreversible was found, not that the state is correct
- **Duplication needs a reason**. A check that both a hook and CI run is there because CI alone would be too late, and both call the same command

## Bypass Policy

### Normal Operation

- **`git commit --no-verify` and `git push --no-verify` are not used**, by a person, a skill or a script. The flag skips every check of the stage at once, the secret scan included
- When a check fails, fix its cause. A pushed secret cannot be taken back, and a subject already in history stays there

### Exception: A Check That Failed for Reasons Outside the Change

A hook failure is evidence about the change only when **the change caused** that failure. The workflow checks read the whole working tree rather than the commit range, so the following two are not such cases.

- **Files from another session**. Uncommitted files that another window is editing fail the check for a push that does not contain them
- **The base branch is already failing**. This can be confirmed by running the same target on the base

In these two, skip only the check that failed, by name, with `LEFTHOOK_EXCLUDE=<command>`, and fix the cause separately. Three conditions apply.

- **An agent does not decide it alone.** It asks the user; in an agent cluster the lead decides

- **Write in the report and the PR which check was skipped and why it is outside the change**. An exception taken silently cannot be told apart from skipping a real failure
- **`secret-scan` and `commitlint` are never excluded**

### Forbidden Bypasses

- ❌ Using `--no-verify` or `LEFTHOOK=0`, or building either into a shell alias / git alias / IDE default
- ❌ Pushing again with the fix uncommitted. The workflow checks read the working tree, so they pass while the broken commit is what gets pushed
- ❌ Dropping a check from CI because a hook runs it (CI is the authority, and a hook can be skipped)
- ❌ Temporarily commenting out commands in `.lefthook.yaml` and committing

## Relationship with CI

| Role | hook | CI |
| --- | --- | --- |
| Behavior on failure | Stops locally | The PR cannot be merged |
| What it holds | What is too late after the push | Every check except the commit subject |
| Authority | Auxiliary | Authoritative |
| Where configured | `.lefthook.yaml` | `.github/workflows/` |
| Can be skipped | One check by name (exception only) | Cannot be bypassed |

- A check that both sides hold calls **the same command** on both, so behavior is aligned between local ↔ CI
- **CI has no counterpart for commitlint**. It is the one check that only a hook holds
- A state where hooks are "so annoying nobody uses them" loses the checks that CI cannot make up for. Keep to this ADR's speed targets

## Installation and Initialization

```bash
pnpm install                  # devDependency として lefthook が入る
pnpm exec lefthook install    # .git/hooks/ に symlink を配置
```

Running `lefthook install` automatically in `postinstall` is an option, but to avoid placing unneeded hooks during CI builds, this repository is designed to **call `lefthook install` explicitly**. The steps are to be documented in the README.

## Minimal Configuration

**`.lefthook.yaml` is the single source of truth**. This ADR defines only the skeleton (which stage holds commands of which concern) and does not transcribe the command lines each command actually runs. Transcription only adds places where a copy can drift, and anyone wanting to know a hook's behavior always reads `.lefthook.yaml`.

```yaml
commit-msg:
  commands:
    commitlint: ...
pre-push:
  parallel: true
  commands:
    <one command per concern>: ...
```

- The responsibilities of each stage, and the checks run there, are defined by the "Division of Responsibilities by Hook Stage" table above
- **1 command = 1 concern**. Do not chain several checks in one `run:`; split them into commands identifiable by name (on failure, lefthook's output shows which check failed)
- pre-push is `parallel: true`. Do not create ordering dependencies between commands
- **Write every command bare**. Wrapping in `mise exec --` is forbidden entirely by [0003](0003-version-manager.md), and hooks are no exception. Tools are assumed to resolve from the activated PATH; if it fails with `❌ <tool> が PATH にありません`, fix the environment (`make install-tools` + activate), not how the hook is written

### Modification Rules

Concrete commands may be added or updated without revising this ADR (they are adjustments of granularity, not the policy itself). However, the following changes **require revising the ADR**:

- Redefining stage responsibilities (commit-msg / pre-push), including adding a check whose failure a later commit can fix
- Relaxing the bypass policy
- Migrating to a tool other than lefthook
- Raising the speed targets (commit-msg < 5 s, pre-push < 5 s)

## Prohibitions

- ❌ Putting in a hook a check whose failure a later commit can fix (lint / type check / tests / `pnpm build` / e2e) (Enforcement: Prose — **partly mechanizable**. The entry points of these checks appearing in a `run:` of `.lefthook.yaml` can be rejected by spelling, but no rule exists. Whether another check is too late after the push is decided by its meaning)
- ❌ Using `--no-verify`, including through a git alias / shell alias / IDE setting (Enforcement: Prose — **partly mechanizable**. The spelling in a script or a skill can be rejected, but no rule exists. A command typed by hand, an alias and an IDE setting live in the user's environment and do not appear in the repository's diff)
- ❌ Dropping a check that a hook runs from the CI side, except commitlint (Enforcement: Prose — **partly mechanizable**. That the entry point each command in `.lefthook.yaml` calls appears in some workflow's `run:` can be checked by reconciliation, but no rule exists. Whether that step actually runs is decided by evaluating `if:` and is known only at run time)
- ❌ Writing shell scripts directly under `.git/hooks/` (via lefthook only) (Enforcement: Prose — **not mechanizable**. `.git/hooks/` is untracked, and writes there do not appear in the repository's diff)
- ❌ Scattering hook configuration (which command runs at which stage) across files other than `.lefthook.yaml` (scripts / Makefile, etc.). Calling an existing entry point such as `pnpm <script>` / `make <target>` in one line from `run:` is not scattering (it is also a requirement for calling the same command locally and in CI) (Enforcement: Prose — **partly mechanizable**. That each `run:` in `.lefthook.yaml` calls an existing entry point in one line can be checked by reading the YAML, but no rule exists. Whether the called script or target takes over the choice of stage is decided by the meaning of its content)
- ❌ Specifying lefthook's own version with a caret (`^`) (exact pin, following the core dev tool policy of [0004](0004-library-management.md)) (Enforcement: Prose — **mechanizable** (check that the `lefthook` value in `package.json` is a complete version with no range specifier. No rule exists))

## Notes

- The policy resolves the dilemma "hooks get in the way when present, accidents happen when absent" with **a few fast hooks that hold only what CI is too late for + an authoritative CI**
- The concrete content of the lefthook configuration (which command runs at which stage) is adjusted as the repository grows
- The existence of hooks is announced to users in the README (that `pnpm exec lefthook install` is needed)

## Related ADRs

- [0002-formatter-linter.md](0002-formatter-linter.md) — the three stages `pnpm lint:ci` runs in series, and the decision to keep a single biome configuration
- [0004-library-management.md](0004-library-management.md) — the basis for exact-pinning lefthook as a devDependency
- [0054-security-operations.md](0054-security-operations.md) — what the secret scan run in pre-push does, and the judgment not to put the vulnerability scan in hooks
- [0069-git-workflow.md](0069-git-workflow.md) — the commit / PR / release flow after hooks pass
- [0072-ci-configuration.md](0072-ci-configuration.md) — the CI side, which holds every other check
