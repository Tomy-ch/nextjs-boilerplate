---
name: readme-review
description: "Evaluate a README against the repository's documentation criteria."
---

# Readme Review

1. Read the whole canonical README, its referenced code and the comparable canonical documents indexed by the portal manifest.
2. Give one point for each substantive boundary, design intent, convention, mechanism, structure index, operation and substantial prose.
3. Flag component-only reference, stub, index-only and command-only documents (minus two each).
4. Manual-worthy needs three positive points, no negative trigger and all required feature sections; one or two positives without negatives are borderline.
5. Report missing feature sections against current conventions in src/features/README.md, including routes/contracts, states/stories, dependencies and action results.
6. Provide a scorecard with cited passages, classification and the smallest change that would alter it.

Codex roles for this procedure: [doc-reviewer](../../agents/doc-reviewer.toml). Pass the selected scope, inputs and evidence to the relevant role. The coordinator retains approvals and writes. Verify required reviewer independence before reporting an independent review. Use the linked role instructions in the current session for sequential inspections when independence is optional. If a stage requires an independent reviewer, verify the actual Codex worker and disclose an unavailable reviewer before proceeding.
