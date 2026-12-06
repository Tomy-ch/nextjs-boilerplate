---
name: scaffold-test
description: "Generate unit tests for selected presentation-layer symbols."
---

# Scaffold Test

Read the layer requirements, enumerate cases from each subject and confirm each group before writing. Surface subjects that cannot be verified as designed.

Follow the [repository procedure](../../../.claude/skills/scaffold-test/SKILL.md) for the inputs, decision points, resources and verification. Resolve its relative references from that file. Ask confirmation questions in the current conversation. For a chained skill, use its Codex entry when available. If a required capability is unavailable, identify the blocked step before continuing dependent work.

Codex roles for this procedure: [test-perspective-enumerator](../../../.codex/agents/test-perspective-enumerator.toml). Pass the selected scope, inputs and evidence to the relevant role. The coordinator retains approvals and writes. Verify required reviewer independence before reporting an independent review.
