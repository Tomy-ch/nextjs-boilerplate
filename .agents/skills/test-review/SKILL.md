---
name: test-review
description: "Review how tests cover the behavior of a change."
---

# Test Review

Use the five test lenses, independently verify findings and report semantic, branch and symbol coverage with their evidence. Keep the implementation review separate.

Follow the [repository procedure](../../../.claude/skills/test-review/SKILL.md) for the inputs, decision points, resources and verification. Resolve its relative references from that file. Ask confirmation questions in the current conversation. For a chained skill, use its Codex entry when available. If a required capability is unavailable, identify the blocked step before continuing dependent work.

Codex roles for this procedure: [adversarial-reviewer](../../../.codex/agents/adversarial-reviewer.toml), [review-verifier](../../../.codex/agents/review-verifier.toml). Pass the selected scope, inputs and evidence to the relevant role. The coordinator retains approvals and writes. Verify required reviewer independence before reporting an independent review.
