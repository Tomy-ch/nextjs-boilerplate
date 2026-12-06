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

The corresponding Claude Code configuration is documented in [`.claude/README.md`](../.claude/README.md). Skills are ported by meaning through [`sync-ai`](../.claude/skills/sync-ai/SKILL.md), not copied as directories.

## Configuration loading

Codex CLI reads `.codex/config.toml` in a trusted project. It ignores project-local configuration, hooks, and rules when the project is untrusted. Command-line overrides and higher-priority managed settings can change the effective values. Start a new Codex CLI session in this checkout and run `/debug-config` to inspect the enabled configuration layers in precedence order and the source of policy requirements. Run `/status` to inspect the active approval policy and writable roots. The presence of this file alone is not proof of enforcement.

`config.toml` keeps repository defaults narrow. It does not set a sandbox mode, so a user's read-only setting remains effective unless a higher-priority setting overrides it. Personal authentication, providers, model preferences, and MCP connections belong to the user's Codex configuration. Runtime, build, tests, and required CI checks remain independent of Codex ([ADR 0162](../docs/adr/0162-application-independence-from-ai.md)).

## Writing assets

- Add a skill under `skills/<name>/` using a Codex-native workflow and the semantic transfer contract from `sync-ai`. Do not place skills under `.agents/`.
- Add a role under `agents/` only when a skill needs it. Keep its instructions narrow and read-only; the calling skill owns writes and user decisions.
- Keep command prohibitions in `rules/` and verify both a prohibited example and an allowed example with Codex's execution-policy checker.
- Do not put agent tooling on the path of `pnpm build`, `pnpm test`, or required CI checks.
