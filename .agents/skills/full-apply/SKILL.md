---
name: full-apply
description: "Apply approved findings from a completed repository verification."
---

# Full Apply

1. Read `architecture.md`, `mod_*.md` and any `_index.md` and `working.md` from the selected reviews directory (default tmp/reviews).
2. Confirm scope, minimum severity, stopping granularity and dry-run.
3. Order remaining findings Critical through Low, verify each against current code and defer ambiguous design decisions with a reason.
4. Apply related approved findings together, verify the affected behavior, and use $commit only within the agreed scope.
5. After verification record the finding, outcome and actual commit in `working.md` and its module report.
6. On resume reconcile both with Git before selecting the next finding.
