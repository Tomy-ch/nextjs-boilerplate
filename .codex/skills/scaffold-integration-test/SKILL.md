---
name: scaffold-integration-test
description: "Create a test for a confirmed boundary between presentation-layer units."
---

# Scaffold Integration Test

1. Identify two real units and the seam whose contract could fail even if each unit passed alone.
2. Read docs/testing-conventions.md, the owning READMEs and nearby tests.
3. Derive a minimal case matrix covering successful translation, observable failures and boundary conditions.
4. Confirm the file and cases, exercise real collaborating units and replace only external dependencies at their boundary.
5. Leave the run to CI, and report any behavior the seam cannot expose. Follow `docs/playbook.md`, *Do not pre-run the gates*, on running tests and lint locally.
