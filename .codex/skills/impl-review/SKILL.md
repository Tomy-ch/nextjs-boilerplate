---
name: impl-review
description: "Review an implementation diff for correctness and architectural or runtime defects."
---

# Impl Review

1. Run `CLOSED_LOOP_CODEX=1 .agents/closed-loop/marks.sh reviewStartedAt` and resolve base, head and implementer.
2. Select a different available Codex reviewer model and pass one read-only lens for correctness, security, architecture, cohesion or runtime gaps; add type design for changed model guarantees.
3. Give reviewers a single known CI verdict.
4. Deduplicate claims and independently challenge each against callers and counterexamples.
5. The coordinator checks relevant builds and request-time behavior in an isolated local instance when authorized.
6. Distinguish confirmed, plausible, refuted and untested, with file, line, impact and evidence.
7. Confirm external posting; honor local-only requests.
8. Do not change source during the review.

Codex roles for this procedure: [adversarial-reviewer](../../agents/adversarial-reviewer.toml), [review-verifier](../../agents/review-verifier.toml), [type-design-reviewer](../../agents/type-design-reviewer.toml). Pass the selected scope, inputs and evidence to the relevant role. The coordinator retains approvals and writes. Verify required reviewer independence before reporting an independent review. Use the linked role instructions in the current session for sequential inspections when independence is optional. If a stage requires an independent reviewer, verify the actual Codex worker and disclose an unavailable reviewer before proceeding.
