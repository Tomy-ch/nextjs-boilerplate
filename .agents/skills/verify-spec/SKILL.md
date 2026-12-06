---
name: verify-spec
description: "Compare screen specifications with their Next.js routes and behavior."
---

# Verify Spec

Resolve each route and its inputs, pass one scope to each validator and aggregate evidence without deciding ambiguous requirements.

Follow the [repository procedure](../../../.claude/skills/verify-spec/SKILL.md) for the inputs, decision points, resources and verification. Resolve its relative references from that file. Ask confirmation questions in the current conversation. For a chained skill, use its Codex entry when available. If a required capability is unavailable, identify the blocked step before continuing dependent work.

Codex roles for this procedure: [spec-validator](../../../.codex/agents/spec-validator.toml). Pass the selected scope, inputs and evidence to the relevant role. The coordinator retains approvals and writes. Verify required reviewer independence before reporting an independent review.
