---
name: test-review
description: "Review how tests cover the behavior of a change."
---

# Test Review

1. Resolve base, subjects, tests and layer obligations.
2. Review structure, perspectives, assertion semantics, branch-to-meaning coverage and exported symbol coverage as separate lenses.
3. Assign discovery to adversarial-reviewer and each surviving claim to a separate review-verifier. Ask the verifier to identify a wrong implementation that would pass or to refute the finding with an existing assertion.
4. Report counts and locations, prioritize uncovered behavior by impact and distinguish unverified cases.
5. Honor report-only requests; when authorized to close gaps, add the smallest cases, demonstrate failure with the specific faulty behavior, restore the implementation and rerun targeted tests.

Codex roles for this procedure: [adversarial-reviewer](../../../.codex/agents/adversarial-reviewer.toml), [review-verifier](../../../.codex/agents/review-verifier.toml). Pass the selected scope, inputs and evidence to the relevant role. The coordinator retains approvals and writes. Verify required reviewer independence before reporting an independent review. Use the linked role instructions in the current session for sequential inspections when independence is optional. If a stage requires an independent reviewer, verify the actual Codex worker and disclose an unavailable reviewer before proceeding.
