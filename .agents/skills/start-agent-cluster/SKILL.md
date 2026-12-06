---
name: start-agent-cluster
description: Set up a Codex task cluster when the user asks one thread to coordinate multiple workers. Make the invoking thread the coordinator, verify available controls, choose worker models and effort, prepare exact handoffs, and start only independently scoped work. Do not use for a single issue that can run directly through impl-issue or for an ordinary one-agent task.
---

# Start an agent cluster

Use the invoking Codex thread as the coordinator. The skill provides worker setup and handoff; the workflow that owns a worker's assignment remains responsible for that assignment. Do not duplicate its procedure or approvals here.

## Establish the cluster

1. Read the user's objective, the repository instructions, and the workflow that owns each proposed assignment. Check existing tasks and worktrees before creating any. Preserve unrelated work.
2. Identify work that can proceed independently. Give each worker one outcome, a bounded scope, and a reason to run separately. Keep decisions shared by several workers with the coordinator and send their result once. Do not launch workers merely to fill available slots.
3. Inspect the currently available Codex task controls and model roster. Use the task-title control to give this thread a short `統括: <目的>` title when available. Record the actual title returned. If no title control is available, provide the `/rename` action for the user; do not claim it ran. Inspect the coordinator's active model and effort through a supported status control when possible. If `/model` must be used interactively, give the user that action and verify its result before describing a change as active.
4. For each worker, select a desired model and reasoning effort. Start with a lightweight model for bounded mechanical work, a visual specialist for screen-driven work, a balanced coding model for implementation from an approved plan, and a stronger model for open design or adversarial review. Resolve exact model IDs at runtime. Prefer the lowest setting that has met the required quality on comparable work.
5. Test the required launch path with the first real worker. A catalog entry, requested model argument, or prompt asking a worker to think harder does not prove the selected model or effort took effect. Verify what the tool or worker session reports. If effort cannot be set or inspected, label it unverified and do not describe it as configured. Do not create disposable paid tasks solely to probe every model.

## Prepare each handoff

Before launch, produce a worker instruction that includes:

- the specific result and its acceptance conditions;
- the exact repository, branch or worktree, and files or areas it may touch;
- the governing skill or procedure and the documents the worker must read;
- decisions already made, decisions reserved for the coordinator or user, and required stop conditions;
- the checks to run or defer to hooks and CI, as the governing procedure requires;
- the requested model and effort, distinguishing verified settings from preferences;
- the expected return: findings or changed files, evidence, unresolved questions, and handoff state.

Give commands only after checking their current syntax and the repository's command policy. A slash command is a Codex composer action, not a shell executable. Do not put `/model` in a worker prompt and treat it as an executed model change. When a setting requires a user action, provide the exact action and wait before claiming that setting is active.

## Launch and supervise

Use a separate Codex task for an independently executing worker when that capability exists and the user requested a cluster. A new task may inherit this thread's working directory. Require each editing worker to establish and verify its own isolated worktree before editing; never send parallel editing workers into the same checkout. Do not use a protected branch or disturb an existing task's workspace.

Send each worker its complete handoff and record its task identifier, scope, model request, verified settings, worktree, and dependencies. Launch only the workers whose prerequisites are met. Read their actual results; a completion notification alone does not establish success. Reconcile overlapping findings, verify claimed changes against the repository, and send follow-up instructions only for remaining work.

For an issue assigned end to end, check whether the worker's environment has an executable `impl-issue` skill or equivalent. In this repository the Claude skill is at `.claude/skills/impl-issue/SKILL.md`; its presence does not make it invocable in Codex. If no executable equivalent is available, report that capability gap and provide a handoff to an environment that can run it. Its plan approval, trip wires, review questions, and merge conditions remain in force. A cluster does not supply permission to bypass them. Respect the repository's distinction between independent Codex tasks and its read-only Claude subagent pattern.

Report the cluster roster and settings that were actually verified, the assignments started, and any capability that prevented the requested arrangement. If a required control is unavailable, retain the coordinator role and offer a concrete handoff for the user to perform rather than inventing success.
