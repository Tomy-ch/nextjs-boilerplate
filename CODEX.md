# Codex CLI

Read and follow [`AGENTS.md`](AGENTS.md) for the shared repository rules. This file is a Codex entry point, not another copy of those rules.

Task continuation after feedback and progress reports is governed by [`AGENTS.md`'s Task Execution Protocol](AGENTS.md#task-execution-protocol) and [Where You May Stop](AGENTS.md#where-you-may-stop).

## Repository skills

Repository Codex skill sources live in `.codex/skills/<name>/`, alongside Codex's project configuration. Do not put skill files or a skill-directory link under `.agents/`; that directory holds shared machine-readable work records.

Codex CLI does not auto-discover repository skills from `.codex/skills/`. When a task calls for one, read its `SKILL.md` by path and follow it in this session. A `$name` reference inside these local procedures means to read `.codex/skills/name/SKILL.md` and apply that procedure; it does not assert that the skill was registered in the Codex selector. Check its referenced resources before use. Do not report manual loading as automatic skill discovery.

The project `SessionStart` hook supplies this pointer when project hooks are enabled and trusted. The hook is advisory; it does not block commands. Project command rules under `.codex/rules/` apply to out-of-sandbox execution in a trusted checkout. Confirm the active configuration with `/debug-config` and `/status` in a new Codex CLI session.

The trusted project defaults to `workspace-write` with network access and `on-request` approval. It keeps `TMPDIR` writable for the temporary sockets used by repository tools. Higher-priority managed settings and command-line overrides can change the effective policy. The sandbox limits the filesystem; the command rules classify out-of-sandbox invocations. Neither replaces the approval and stopping points in `AGENTS.md`.

## Worktree and Git operations

Fetch `origin` and resolve the live release branch before starting implementation. Work on a feature branch in a separate worktree under the Codex worktree directory. Preserve other worktrees and branches.

Use the repository's `commit` and `submit-pr` skills for commits and pull requests. A normal push to the task's feature branch follows those procedures. The confirmation after amending an existing PR branch, the prohibition on history rewriting, and protected-branch rules remain in `AGENTS.md`. When an existing PR needs its base, use its `baseRefName`; do not infer a replacement release branch.

Use `sh .codex/scripts/git-switch-new.sh BRANCH [START_POINT]` when a new branch must be created in the current worktree. It rejects options and extra arguments. For a separate worktree, use `git worktree add -b BRANCH PATH START_POINT` to create a new branch. This form is allowed by the command rules; other worktree creation forms are not auto-approved by this rule.

For routine Git operations, `git add -- PATH`, `git diff -- PATH`, `git diff --cached -- PATH`, `git log -- PATH`, and `git show -- PATH` end option parsing before path arguments. The rules allow these forms and the listed Git lookups. Use the repository's commit and PR procedures for commits and pushes.

## Running make

For the checks listed in `.codex/scripts/make-ai.sh`, invoke `sh .codex/scripts/make-ai.sh ai-<target>` with one target and no extra arguments. The script also accepts `help`, `load-status`, and `base-branch` as read-only lookups. Confirm the script's location and workdir when the tool prompts for approval. Direct `make` remains available for other tasks under the approval rules in `AGENTS.md`. Invoke exactly one target per tool call, including `ai-` targets. Never append another target or use a Make variable or option to run an additional operation under the first target's approval.

## Command arguments and approvals

Keep options and environment variables with the command that consumes them. For example, set a Vitest worker limit on the test invocation when needed. For a normal push, use `git push origin <branch>` with its hooks enabled and read the tool output directly.

When a one-off invocation needs a specific environment override or log redirection, request approval for that invocation. Avoid proposing a permanent rule tied to a branch name or a temporary log path.

Pass the target directory as the execution tool's `workdir` and invoke an approved command in the argument order matched by its rule. Do not prepend `env`, shell wrappers, or assignments when that changes the matched prefix. If the sandbox denies an expected command, inspect the actual invocation and loaded rules before retrying; do not widen permissions or move worktrees merely to avoid the denial.

The rules allow ordinary `gh` read commands for PRs, issues, runs, workflows, releases, repository details, and search. Use `sh .codex/scripts/gh-read.sh api-get <path>` for a GitHub REST GET, or `graphql-query <query>` for a named read-only query. The script rejects sensitive paths and mutation terms. Inspect the response because issue and PR bodies can contain user-written sensitive material. For direct `gh api` calls, state the REST method or the GraphQL operation, the target, and any effects of the request. Obtain one-time approval before executing it. For GitHub deletions, repository archiving, and workflow disabling, state the target and impact and obtain one-time approval. Explain whether deleted resources can be restored.

Starting task-owned services, checking their loopback endpoints through `.codex/http-probe.sh`, and stopping them are one runtime-verification sequence when the implementation is authorized. If the sandbox blocks a required socket or loopback request, request the smallest tool escalation that covers the check. If escalation is rejected, do not switch tools to evade it.
