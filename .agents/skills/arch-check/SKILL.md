---
name: arch-check
description: "Audit kernel responsibilities against each layer README."
---

# Arch Check

1. Resolve the requested changed/full scope, base and exact file list.
2. For each affected kernel read its README audit table and the dependency matrix in architecture.ts.
3. Obtain the CI verdict once or record it as unknown.
4. Give each auditor its kernel files, the complete diff file list and that verdict.
5. Report each README row as covered, violated, suggested or unevaluated with its evidence; report a missing criterion against the README.
6. Use the type-design role for a full model audit.
7. Leave source untouched.

Codex roles for this procedure: [arch-auditor](../../../.codex/agents/arch-auditor.toml), [type-design-reviewer](../../../.codex/agents/type-design-reviewer.toml). Pass the selected scope, inputs and evidence to the relevant role. The coordinator retains approvals and writes. Verify required reviewer independence before reporting an independent review. Use the linked role instructions in the current session for sequential inspections when independence is optional. If a stage requires an independent reviewer, verify the actual Codex worker and disclose an unavailable reviewer before proceeding.
