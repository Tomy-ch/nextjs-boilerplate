---
test-requirement: unit
---

# telemetry

The surface that assembles browser-originated signals and sends them to the relay, plus browser-side instrumentation.

**This directory does not declare the import ceiling.** Boundaries are declared at an element's root, and the root of the element containing this directory is [`adapters/`](../../README.md) ([0008](../../../../docs/adr/0008-frontend-responsibility.md)).

## Differences from the Parent

**The verification requirement differs from the parent's.** `adapters` declares `integration`, but it applies to modules that
**directly hold** `fetch` (or an injected `fetchImpl`) ([README](../../README.md#operations),
*Operations*). Reports and spans leave through `sendBeacon`; [`report-telemetry.ts`](report-telemetry.ts) holds a
`keepalive` `fetch` only as the fallback when `sendBeacon` is unavailable, and that fallback is pinned by the module's
unit test. Turning requests into spans is done by OTel's instrumentation; the code in this directory holds only
assembly, registration and that single fallback.

**The decision is made by "does the module go outside", not by its directory location.**

| Module | Verification | Reason |
| --- | --- | --- |
| [`report-telemetry.ts`](report-telemetry.ts) | `unit` | Assembles reports and hands them to `sendBeacon`, falling back to a `keepalive` `fetch` |
| [`route-pattern.ts`](route-pattern.ts) | `unit` | Restores the route pattern from a path |
| [`browser-tracer.ts`](browser-tracer.ts) | `unit` | Assembles and registers the OTel provider and instrumentation. Spans are sent through `sendBeacon` by the relay exporter |

**Span names do not include the query.** Conditions differ per request, so including them scatters requests to the same route across different names ([0048](../../../../docs/adr/0048-client-observability.md)). The default instrumentation includes the query in `url.full` when sending the span to the BFF. The relay applies the browser span redaction rule in [0047](../../../../docs/adr/0047-observability-logging.md) before collector export.

## What Belongs Here

- Assembling and sending reports, and starting browser-side instrumentation

## What Does Not Belong Here

- Business logic, receiving-side validation (held by `server/telemetry/`)

## Related ADRs

The decisions this compartment's code depends on. **Comments do not point at ADRs directly; they follow this section**
([docs/rules.md](../../../../docs/rules.md#comments)). The list for the whole layer is held by the
[parent README](../../README.md).

- [0048](../../../../docs/adr/0048-client-observability.md) — What is measured and what is sent. What may go into a span name
- [0043](../../../../docs/adr/0043-bff-abuse-protection-boundary.md) — The limits the receiving endpoint holds. The sending side's truncation is a copy of them
- [0049](../../../../docs/adr/0049-testing-strategy.md) — Per-layer verification responsibilities (why it is treated as `unit`)
