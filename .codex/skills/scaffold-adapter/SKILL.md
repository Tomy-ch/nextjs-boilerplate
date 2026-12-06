---
name: scaffold-adapter
description: "Create one server-side adapter for an operation already present in the fetched OpenAPI contract. Use for a new fetch seam; edit an existing adapter directly and use a different path for browser-side connections."
---

# Scaffold Adapter

1. Resolve the name and `operationId`s. Read `src/adapters/README.md`, `src/adapters/server/http/README.md`, the fetched contract, generated schema, generator and a comparable sibling. Check that every operation exists, `make ai-api-gen-check` passes, the generator target is free and the display type exists or is being created. Stop and hand off missing backend contracts; regenerate drift through the documented generator, never by editing generated files.
2. Derive classification, connection port, `allowAnonymous`, lifetime, taint, display mapping and URL budget from the README and the operation's `security` and response. Give a source for each. If a required answer has no source, stop and state what would settle it.
3. Plan against every applicable `## Audit Criteria` row and `forbidden` tag in the adapter README. Name the generated files, exports and tests. Confirm the plan before writing.
4. Run `pnpm gen adapter <name>`; stop if it refuses the path. Fill only its placed files with the planned seam. Use the generated schema internally and return a display type without exposing generated types in public signatures. Remove the generator's test that pins the discarded stub; let the test skill in Step 5 write the real tests. Do not add comments or dependencies.
5. Check the result against the plan. Chain `$scaffold-integration-test` for the request boundary; standalone, also chain `$scaffold-test` for mapping and units. From `$scaffold-slice`, leave the unit pass to its shared test step. Standalone, finish with `$settle-comments`; from the slice, leave that pass to its coordinator. Report derivations, files, tests and any hand-off. Do not commit.

Write only under `src/adapters/` via the generator and edits to its output. `openapi/` and `src/adapters/gen/` remain read-only here.
