---
name: readme-review
description: "Evaluate a README against the repository's documentation criteria."
---

# Readme Review

Read the whole target, score each applicable criterion with evidence and apply the feature-specific required-section check where relevant.

Follow the [repository procedure](../../../.claude/skills/readme-review/SKILL.md) for the inputs, decision points, resources and verification. Resolve its relative references from that file. Ask confirmation questions in the current conversation. For a chained skill, use its Codex entry when available. If a required capability is unavailable, identify the blocked step before continuing dependent work.

Codex roles for this procedure: [doc-reviewer](../../../.codex/agents/doc-reviewer.toml). Pass the selected scope, inputs and evidence to the relevant role. The coordinator retains approvals and writes. Verify required reviewer independence before reporting an independent review.
