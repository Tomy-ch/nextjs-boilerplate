---
name: back-prop
description: "Reconcile layer README claims with the current implementation."
---

# Back Prop

1. Select changed or full scope.
2. For each kernel compare README claims with implementation, repeated undocumented patterns, duplicated rules and feature vocabulary leaking into common guidance.
3. Return the README passage, source locations and the owner of each discrepancy.
4. Confirm each proposed edit to a layer README, then use $canonicalize-doc for its mirror.
5. Report issues belonging to an ADR, skill or business owner to that owner.

Codex roles for this procedure: [drift-detector](../../../.codex/agents/drift-detector.toml). Pass the selected scope, inputs and evidence to the relevant role. The coordinator retains approvals and writes. Verify required reviewer independence before reporting an independent review. Use the linked role instructions in the current session for sequential inspections when independence is optional. If a stage requires an independent reviewer, verify the actual Codex worker and disclose an unavailable reviewer before proceeding.
