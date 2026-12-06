---
name: impl-review
description: "Review an implementation diff for correctness and architectural or runtime defects."
---

# Impl Review

Select a reviewer independent of the implementer, pass one lens per finder and verify surviving findings. The coordinator owns runtime checks and approval before posting.

Follow the [repository procedure](../../../.claude/skills/impl-review/SKILL.md) for the inputs, decision points, resources and verification. Resolve its relative references from that file. Ask confirmation questions in the current conversation. For a chained skill, use its Codex entry when available. If a required capability is unavailable, identify the blocked step before continuing dependent work.

Codex roles for this procedure: [adversarial-reviewer](../../../.codex/agents/adversarial-reviewer.toml), [review-verifier](../../../.codex/agents/review-verifier.toml), [type-design-reviewer](../../../.codex/agents/type-design-reviewer.toml). Pass the selected scope, inputs and evidence to the relevant role. The coordinator retains approvals and writes. Verify required reviewer independence before reporting an independent review.
