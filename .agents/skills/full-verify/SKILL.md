---
name: full-verify
description: "Verify repository structure and implementation against an agreed document set."
---

# Full Verify

Run a resumable, two-pass review in the current Codex session.

1. Agree on the design basis, source paths, exclusions, unit granularity and output directory (default tmp/reviews).
2. Record the revision, working-tree changes and unit-to-file mapping there.
3. In the Codex session, run the architecture pass first and save `architecture.md`.
4. Give each implementation pass its unit and that architecture report.
5. Save each finished unit as `mod_<id>.md`; include location, governing decision, observed consequence, evidence and 重大度 (Critical, High, Medium or Low).
6. A fully checked clean unit gets 問題なし.
7. Resume using only completed units whose inputs and basis still match.
8. Aggregate the unit counts, findings and unchecked scope into `_index.md` unless disabled.
9. Only the coordinator writes reports.
10. These checkpoints allow a later Codex session to resume without a background service.

Codex roles for this procedure: [arch-verifier](../../../.codex/agents/arch-verifier.toml), [impl-verifier](../../../.codex/agents/impl-verifier.toml). Pass the selected scope, inputs and evidence to the relevant role. The coordinator retains approvals and writes. Verify required reviewer independence before reporting an independent review. Use the linked role instructions in the current session for sequential inspections when independence is optional. If a stage requires an independent reviewer, verify the actual Codex worker and disclose an unavailable reviewer before proceeding.
