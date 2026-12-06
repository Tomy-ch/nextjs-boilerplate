---
name: full-verify
description: "Verify repository structure and implementation against an agreed document set."
---

# Full Verify

Use the in-session procedure for Codex. Fix the basis first, separate the structure pass from the per-unit implementation pass, and preserve the report layout. A resumable background run needs its documented runner and separate authorization.

Follow the [repository procedure](../../../.claude/skills/full-verify/SKILL.md) for the inputs, decision points, resources and verification. Resolve its relative references from that file. Ask confirmation questions in the current conversation. For a chained skill, use its Codex entry when available. If a required capability is unavailable, identify the blocked step before continuing dependent work.

Codex roles for this procedure: [arch-verifier](../../../.codex/agents/arch-verifier.toml), [impl-verifier](../../../.codex/agents/impl-verifier.toml). Pass the selected scope, inputs and evidence to the relevant role. The coordinator retains approvals and writes. Verify required reviewer independence before reporting an independent review.
