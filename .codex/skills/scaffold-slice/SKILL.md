---
name: scaffold-slice
description: "Coordinate a new feature slice from an existing backend contract through model, adapter, feature scaffold and app entry points. Use for the whole data path; use new-feature for the screen's look or an individual scaffold for one layer."
---

# Scaffold Slice

This skill owns the order and hand-offs. Its children and generators write source; this skill writes no source directly.

1. Read `docs/playbook.md`, `openapi/README.md`, `architecture.ts` and the child skills. Resolve and confirm feature and screen names, operation IDs, shared display types and needed entry points. Detect existing paths and omit those steps from the confirmed chain.
2. Check every operation in the fetched contract and run `make ai-api-gen-check`. For a missing published operation, propose the exact `openapi/sources.yaml` ref move and confirm it before running `make ai-api-fetch` and `make ai-api-gen`. If the backend has not published it, stop. Never hand-edit generated files. List consumers of changed shared schemas.
3. Chain `$scaffold-model` for shared types, then `$scaffold-adapter` for the fetch seam. Pass names, shapes, operation IDs and prior decisions. Stop on any child's unresolved derivation or blocking failure.
4. Run `pnpm gen feature <name> --screen=<screen>` when the screen directory is absent. Leave view, stories, specification and screen tests to `$new-feature` after the look is decided.
5. Chain `$scaffold-route` for each needed entry point. Record a child's sourced decision that an entry point belongs elsewhere and continue when that is not a failure.
6. Chain `$scaffold-test` once for new model, adapter unit and app action subjects. Leave screen units to `$new-feature`; request boundary tests came from the adapter and route skills. Run `$settle-comments` once over all touched declarations.
7. Run `$arch-check` in changed-files mode on affected kernels, including untracked files. Relay its complete report without treating it as a fix. Report ran, skipped or stopped status for each step, files and schema consumers, model reviewer status and the screen hand-off. Ask separately for `$impl-review` and `$test-review` with an estimate per `AGENTS.md`; do not run them here. Do not commit or push.
