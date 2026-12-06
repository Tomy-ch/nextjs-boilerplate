---
name: scaffold-model
description: "Place a shared display type or minimal pure display function in the model kernel after checking its acceptance and audit criteria. Use for a new shared model, not a feature-local type, contract copy or edit to an existing module."
---

# Scaffold Model

1. Resolve the name, screen meaning, referrers, states, fields and backend identifiers; ask for missing product meaning rather than inventing the type. Read `src/model/README.md`, ADRs 0027, 0028 and 0029, `src/adapters/README.md` when an adapter returns the type, and comparable siblings. Stop if the model README places it in a feature or refuses business logic or a copied contract type.
2. Make a plan with one answer for every `## Audit Criteria` row and `forbidden` tag. Name the file, exports, branded identifiers and test subject. Confirm the plan before writing. Do not add dependencies, public `unknown`, casts or comments.
3. Write only the planned module under `src/model/`. If its README maintains a module table, update the English row and use `$canonicalize-doc` for its Japanese mirror.
4. Have an independent Codex worker apply [type-design-reviewer](../../../.codex/agents/type-design-reviewer.toml) to the written types, passing the exact files and static verdict. The reviewer is read-only and must be separate from the author; if unavailable, report the review as unverified. Show findings and obtain the user's decision before applying each suggested change. Record what the pass covered for the later `$impl-review` estimate.
5. Standalone, chain `$scaffold-test` and `$settle-comments`. From `$scaffold-slice`, leave both to its shared passes. Report the audit-row plan, reviewer findings, tests and README gaps. Do not commit.
