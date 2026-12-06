---
name: arch-check
description: "Audit kernel responsibilities against each layer README."
---

# Arch Check

Resolve the affected kernels once. Pass the same static verdict and each kernel's file list to its auditor. Report missing README criteria separately.

Follow the [repository procedure](../../../.claude/skills/arch-check/SKILL.md) for the inputs, decision points, resources and verification. Resolve its relative references from that file. Ask confirmation questions in the current conversation. For a chained skill, use its Codex entry when available. If a required capability is unavailable, identify the blocked step before continuing dependent work.

Codex roles for this procedure: [arch-auditor](../../../.codex/agents/arch-auditor.toml), [type-design-reviewer](../../../.codex/agents/type-design-reviewer.toml). Pass the selected scope, inputs and evidence to the relevant role. The coordinator retains approvals and writes. Verify required reviewer independence before reporting an independent review.
