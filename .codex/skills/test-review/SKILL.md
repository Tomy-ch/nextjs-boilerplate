---
name: test-review
description: "Review how tests cover the behavior of a change."
---

# Test Review

1. Resolve base, subjects, tests and layer obligations.
2. Review structure, perspectives, assertion semantics, branch-to-meaning coverage and exported symbol coverage as separate lenses.
3. Assign discovery to adversarial-reviewer and each surviving claim to a separate review-verifier. Ask the verifier to identify a wrong implementation that would pass or to refute the finding with an existing assertion.
4. Report counts and locations, prioritize uncovered behavior by impact and distinguish unverified cases.
5. Honor report-only requests; when authorized to close gaps, add the smallest cases, demonstrate in one targeted run, after every case is written, that each case's own assertion fails because of its own faulty behavior (split the run when one fault reaches another case), restore the implementation and leave the passing run to CI.

Codex roles for this procedure: [adversarial-reviewer](../../agents/adversarial-reviewer.toml), [review-verifier](../../agents/review-verifier.toml). Pass the selected scope, inputs and evidence to the relevant role. The coordinator retains approvals and writes. Verify required reviewer independence before reporting an independent review. Use the linked role instructions in the current session for sequential inspections when independence is optional. If a stage requires an independent reviewer, verify the actual Codex worker and disclose an unavailable reviewer before proceeding.
