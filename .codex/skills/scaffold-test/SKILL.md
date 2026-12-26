---
name: scaffold-test
description: "Generate unit tests for selected presentation-layer symbols."
---

# Scaffold Test

1. Resolve the selected file, symbol or uncovered units and their layer duties from docs/testing-conventions.md.
2. Derive inputs, branches, expected public effects and failure cases independently of existing assertions.
3. Use the perspective enumerator when independent enumeration is needed.
4. Confirm each group, create colocated tests with repository naming and Japanese case descriptions, state which wrong behavior each assertion distinguishes, and leave the run to CI, reporting the tests as not run. Follow `docs/playbook.md`, *Do not pre-run the gates*, on running tests and lint locally.
5. Surface unreachable cases with their reason.

Codex roles for this procedure: [test-perspective-enumerator](../../agents/test-perspective-enumerator.toml). Pass the selected scope, inputs and evidence to the relevant role. The coordinator retains approvals and writes. Verify required reviewer independence before reporting an independent review. Use the linked role instructions in the current session for sequential inspections when independence is optional. If a stage requires an independent reviewer, verify the actual Codex worker and disclose an unavailable reviewer before proceeding.
