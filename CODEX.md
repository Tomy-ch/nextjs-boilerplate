# Codex CLI

Read and follow [`AGENTS.md`](AGENTS.md) for the shared repository rules. This file is a Codex entry point, not another copy of those rules.

Task continuation after feedback and progress reports is governed by [`AGENTS.md`'s Task Execution Protocol](AGENTS.md#task-execution-protocol) and [Where You May Stop](AGENTS.md#where-you-may-stop).

The project `SessionStart` hook supplies this pointer when project hooks are enabled and trusted. The hook is advisory; it does not block commands. Project command rules under `.codex/rules/` apply to out-of-sandbox execution in a trusted checkout. Confirm the active configuration with `/debug-config` and `/status` in a new Codex CLI session.
