# Codex CLI

Read and follow [`AGENTS.md`](AGENTS.md) for the shared repository rules. This file is a Codex entry point, not another copy of those rules.

Task continuation after feedback and progress reports is governed by [`AGENTS.md`'s Task Execution Protocol](AGENTS.md#task-execution-protocol) and [Where You May Stop](AGENTS.md#where-you-may-stop).

## Repository skills

Repository Codex skill sources live in `.codex/skills/<name>/`, alongside Codex's project configuration. Do not put skill files or a skill-directory link under `.agents/`; that directory holds shared machine-readable work records.

Codex CLI does not auto-discover repository skills from `.codex/skills/`. When a task calls for one, read its `SKILL.md` by path and follow it in this session. A `$name` reference inside these local procedures means to read `.codex/skills/name/SKILL.md` and apply that procedure; it does not assert that the skill was registered in the Codex selector. Check its referenced resources before use. Do not report manual loading as automatic skill discovery.

The project `SessionStart` hook supplies this pointer when project hooks are enabled and trusted. The hook is advisory; it does not block commands. Project command rules under `.codex/rules/` apply to out-of-sandbox execution in a trusted checkout. Confirm the active configuration with `/debug-config` and `/status` in a new Codex CLI session.

## Running make

Invoke `make` with exactly one target per tool call, including `ai-` targets. For example, run `make ai-actionlint` and `make ai-shellcheck` in separate calls. Request any required approval for each target and its arguments. Never append another target or use a Make variable or option to run an additional operation under the first target's approval.

## Command arguments and approvals

Keep options and environment variables with the command that consumes them. For example, set a Vitest worker limit on the test invocation when needed. For a normal push, use `git push origin <branch>` with its hooks enabled and read the tool output directly.

When a one-off invocation needs a specific environment override or log redirection, request approval for that invocation. Avoid proposing a permanent rule tied to a branch name or a temporary log path.
