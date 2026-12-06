---
name: settle-comments
description: "Decide which comments and TSDoc a change requires."
---

# Settle Comments

Inspect complete comment blocks and named declarations. Classify repetition, confirm the proposed actions and apply code and documentation moves together.

Follow the [repository procedure](../../../.claude/skills/settle-comments/SKILL.md) for the inputs, decision points, resources and verification. Resolve its relative references from that file. Ask confirmation questions in the current conversation. For a chained skill, use its Codex entry when available. If a required capability is unavailable, identify the blocked step before continuing dependent work.

Codex roles for this procedure: [comment-reviewer](../../../.codex/agents/comment-reviewer.toml). Pass the selected scope, inputs and evidence to the relevant role. The coordinator retains approvals and writes. Verify required reviewer independence before reporting an independent review.
