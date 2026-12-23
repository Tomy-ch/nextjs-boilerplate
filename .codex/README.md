# `.codex/`

Codex-specific repository configuration and skill sources live here. [`AGENTS.md`](../AGENTS.md) remains the common operating contract for coding agents. [`CODEX.md`](../CODEX.md) defines how to load local skills explicitly.

## Layout

| Path | Responsibility |
| --- | --- |
| `config.toml` | Project-scoped Codex defaults for a trusted checkout. It does not carry credentials, personal model choices, or MCP settings. |
| `agents/` | Project-scoped role definitions used by Codex skills. Add roles as the skills that call them are ported. |
| `skills/` | Repository Codex skill sources. Read each `SKILL.md` by path; Codex CLI does not auto-discover this location. |
| `hooks.json` | Project lifecycle hooks, when a workflow needs them. A hook that only advises does not enforce a prohibition. |
| `rules/` | Command execution policy, separate from prose instructions. |
| `scripts/` | Fixed-argument entry points for commands whose complete invocation cannot be checked by a prefix rule. |

The corresponding Claude Code configuration is documented in [`.claude/README.md`](../.claude/README.md). Skills are ported by meaning through [`sync-ai`](../.claude/skills/sync-ai/SKILL.md), not copied as directories.

## Configuration loading

Codex CLI reads `.codex/config.toml` in a trusted project. It ignores project-local configuration, hooks, and rules when the project is untrusted. Command-line overrides and higher-priority managed settings can change the effective values. Start a new Codex CLI session in this checkout and run `/debug-config` to inspect the enabled configuration layers in precedence order and the source of policy requirements. Run `/status` to inspect the active approval policy and writable roots. The presence of this file alone is not proof of enforcement.

In a trusted checkout, review and trust the new or changed `PreToolUse` hook in `/hooks`. Before `apply_patch` runs, the [shared doc-router](../.agents/README.md#doc-router) gives the model the matching document paths and why they apply. The hook provides guidance and leaves approval to the active policy.

`config.toml` sets `workspace-write`, `on-request` approval, no login shell, and network access in the workspace sandbox. It excludes `/tmp` from implicit writable roots and retains the directory named by `TMPDIR` because repository tools create temporary sockets there. Managed settings and command-line overrides can change the effective policy. Personal authentication, providers, model preferences, and MCP connections belong to the user's Codex configuration. Runtime, build, tests, and required CI checks remain independent of Codex ([ADR 0082](../docs/adr/0082-application-independence-from-ai.md)).

The command rules classify out-of-sandbox execution; they do not expand filesystem access inside the sandbox. `rules/routine-approvals.rules` allows Git lookups, option-terminated path operations, worktree listing, and `git worktree add -b` for a new branch. `rules/github.rules` allows ordinary GitHub read commands and prompts for direct `gh api`, GitHub deletions, repository archiving, and workflow disabling. Hooks, fixed-argument scripts, commits, pushes, and direct Make calls require confirmation because prefix rules cannot validate the workdir or all trailing arguments. A direct `make <target>` allowance would also allow appended targets and options. Use `codex execpolicy check` on both allowed and prohibited examples after changing a rule; the checker evaluates the files passed to it, while session trust and managed requirements are separate.

The scripts each validate their whole argument list. `scripts/make-ai.sh` accepts one selected, non-destructive `ai-` check or the `help`, `load-status`, and `base-branch` lookups. `scripts/git-switch-new.sh` accepts a valid feature, bugfix, or hotfix branch and optional start point. `scripts/gh-read.sh` fixes REST requests to GET and rejects sensitive paths and GraphQL mutation terms. See [`CODEX.md`](../CODEX.md) for the execution workflow.

## Closed-loop feedback

For local Codex sessions, review the project's lifecycle hooks with `/hooks`. Session start opens or resumes the work window and queues delivery of closed windows. Manual compaction rotates the window, and session end closes it.

Use `make closed-loop-send-dry` to inspect pending observations. The [shared closed-loop mechanism](../.agents/README.md#closed-loop) sends only the Codex counts and phase timestamps and feeds them into the existing weekly workflow.

## Writing assets

- Add a skill under `skills/<name>/` using a Codex-native workflow and the semantic transfer contract from `sync-ai`. Do not place skills under `.agents/`.
- Add a role under `agents/` only when a skill needs it. Keep its instructions narrow and read-only; the calling skill owns writes and user decisions.
- Keep command prohibitions in `rules/` and verify both a prohibited example and an allowed example with Codex's execution-policy checker.
- Do not put agent tooling on the path of `pnpm build`, `pnpm test`, or required CI checks.
