---
name: supply-chain-triage
description: "Assess provenance and release signals for a flagged artifact."
---

# Supply Chain Triage

1. Fix ecosystem, baseline, candidate, artifact identity and quarantine window.
2. Read publisher history, source-to-artifact attestation, complete baseline diff and the new dependency/permission surface from registry and source metadata without executing the artifact.
3. Record evidence per axis P/A/D/S, scoring 0 (continuity) to 3 (adverse) or ? (unknown).
4. Sums 0–2/3–5/6–8/9–12 mean LOW/MEDIUM/HIGH/CRITICAL; a 3 floors risk at HIGH.
5. With two unknowns return INSUFFICIENT-EVIDENCE; with one, do not assert LOW on incomplete evidence.
6. State exposure separately.
7. Return evidence to the owning update skill and preserve its quarantine and approval rules.
