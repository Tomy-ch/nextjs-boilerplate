---
name: verify-spec
description: "Compare screen specifications with their Next.js routes and behavior."
---

# Verify Spec

1. For changed/full scope resolve the route list from `scripts/lib/spec-routes.ts` and its route/spec mapping.
2. Pair each canonical route spec with its segment, associated feature, adapter and story or test evidence.
3. Give each validator the resolved route and promises.
4. Compare inputs, states, actions, errors and navigation against the implementation; cite both locations and distinguish contradicted, missing and unverifiable promises.
5. Aggregate counts across all routes and hand unsettled requirements to the owner without changing them.

Codex roles for this procedure: [spec-validator](../../../.codex/agents/spec-validator.toml). Pass the selected scope, inputs and evidence to the relevant role. The coordinator retains approvals and writes. Verify required reviewer independence before reporting an independent review. Use the linked role instructions in the current session for sequential inspections when independence is optional. If a stage requires an independent reviewer, verify the actual Codex worker and disclose an unavailable reviewer before proceeding.
