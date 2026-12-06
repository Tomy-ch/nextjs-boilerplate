---
name: settle-comments
description: "Decide which comments and TSDoc a change requires."
---

# Settle Comments

1. At implementation close use the touched declarations as scope.
2. Read docs/rules.md's Comments section and the whole block and signature of each named declaration, including nested functions.
3. Inventory missing TSDoc, redundant explanations, misplaced decisions and repeated rationale across files; identify the owning destination before moving prose.
4. Preview each proposed keep/edit/move/remove action and ask before writing.
5. In report-only mode leave files untouched.
6. Verify tags against the signature and update a receiving document and its mirror together.

Codex roles for this procedure: [comment-reviewer](../../../.codex/agents/comment-reviewer.toml). Pass the selected scope, inputs and evidence to the relevant role. The coordinator retains approvals and writes. Verify required reviewer independence before reporting an independent review. Use the linked role instructions in the current session for sequential inspections when independence is optional. If a stage requires an independent reviewer, verify the actual Codex worker and disclose an unavailable reviewer before proceeding.
