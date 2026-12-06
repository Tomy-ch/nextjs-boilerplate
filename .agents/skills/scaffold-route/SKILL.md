---
name: scaffold-route
description: "Create a new app Route Handler or app-level Server Action after deciding whether that entry point belongs in app. Use for same-origin browser access or principal assertion, not pages, metadata or feature-local actions."
---

# Scaffold Route

1. Resolve the element, route path, existing adapter functions and caller. Read ADR 0025, `src/app/README.md`, `src/app/api/README.md`, `architecture.ts` and the relevant `docs/playbook.md` row. Use `$scaffold-adapter` first if the required adapter does not exist.
2. Decide from those sources whether the entry point is needed. A server-rendered screen can call an adapter through its feature without a Route Handler; an action without principal assertion belongs in its feature. Send pages and layouts to `$new-feature`. Stop and explain the owning section when this skill is the wrong home.
3. Plan one answer for every applicable `## Audit Criteria` row and `forbidden` tag, naming excluded rows and why. Name the path, exports, called adapters and tests. Confirm the plan before writing.
4. Write only the new `route.ts` or `actions.ts` under `src/app/`. A Route Handler validates input, delegates to adapters and uses the README's response helpers; no raw fetch or business decision. Every exported app-level action asserts the principal as its first operation, before parsing input, calling an adapter or mutating. Do not add comments or dependencies or remove a user-visible element without its required decision.
5. Check the file against the plan. Name a new Route Handler boundary in the report for `$context-map`. Chain `$scaffold-integration-test` for a handler; standalone, chain `$scaffold-test` for an action. From `$scaffold-slice`, leave the action's unit pass to its shared test step. Standalone, finish with `$settle-comments`; from the slice, leave it to the coordinator. Do not commit.
