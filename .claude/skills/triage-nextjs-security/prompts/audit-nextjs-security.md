# Next.js Attack-Path Audit

This file is the worker's single source of investigation criteria. The orchestrator provides the repository root, scope, runtime mode, optional backend path, user question, and known deployment facts. Return findings in Japanese; do not ask the user questions or edit tracked files.

## Establish the applicable system

Read `AGENTS.md`, the owning README and relevant entries of `docs/adr/README.md`, `docs/design/README.md`, and `docs/rules.md`. Determine the installed `next` and React versions from the manifest **and lockfile**, the router, `cacheComponents`, runtimes, output mode, hosting, and reverse proxy/CDN behavior. Treat deployment facts missing from the repository and prompt as unknown. Read applicable installed documentation under `node_modules/next/dist/docs/` when available; otherwise use versioned official documentation and state that the installed copy was unavailable.

Use current primary sources for framework behavior and advisories: [Next.js security advisories](https://github.com/vercel/next.js/security/advisories), [Next.js data security](https://nextjs.org/docs/app/guides/data-security), and official documentation for the affected version. Record publication date, affected and fixed ranges, prerequisites, and later corrections. An advisory's severity does not prove its exploit is reachable here. A patched version removes that known defect, not the attack pattern from triage. If current sources cannot be reached, say which claims are unverified.

## Construct attack paths

Inventory relevant entry points and data flows. For each candidate, write **attacker-controlled input → Next.js mechanism → trust or cache boundary → impact** before looking for a defense. Start with these families, then add patterns from current advisories or the actual deployment:

| Family | Attack path to consider |
| --- | --- |
| Shared caches and PPR | User, tenant, locale, route param, binary argument, RSC variant, or fallback shell is absent from a shared cache key; attacker-controlled content reaches later visitors |
| Server Actions and Route Handlers | Direct invocation, object ID substitution, missing action-level authorization, cross-origin form submission, unsafe `allowedOrigins`, or oversized/crafted requests |
| RSC boundary | Secret, token, or excessive personal data reaches client props, serialized payload, metadata, or an Action closure |
| Proxy, routing, and prefetch | Matcher or internal-header confusion bypasses a check; redirect/rewrite or CDN cache varies on fewer inputs than the response |
| Images and generated metadata | Remote image URL or redirect reaches an unintended host; SVG/codec parsing, `next/og`, variant cardinality, or image cache consumes resources |
| Self-hosted transport | Host-controlled forwarding, rewrite request smuggling, WebSocket upgrades, or response framing mixes clients or reaches an internal service |
| Runtime and delivery | Cookie values escape through framework headers; CSP/nonce, static output, and caching assumptions disagree with delivered responses |

For each family, distinguish an application flaw from a version-specific framework defect and an upstream library defect. A fixed historical CVE remains an attack-class triage candidate. Record the feature or deployment change that would make a currently absent path relevant. Do not claim absence from a keyword search alone.

## Verify the risky implementation

For each relevant path, inspect the actual implementation that would supply its prerequisite. Identify concrete instances such as cached functions and their callers, Action and Route Handler authorization points, values passed across the RSC boundary, Proxy matchers and destination routes, image sources and optimizer settings, and response-forwarding code. Trace attacker-controlled values to the sensitive operation and identify the exact guard that would execute there. Include indirect calls and configuration that changes the path; a package version, advisory title, declared control, or keyword match alone cannot establish that the risky implementation exists or is absent.

Assign an **implementation status** independently of the advisory and attack-path verdict: `存在` when source shows the risky pattern and its prerequisite, `不在を確認` when the relevant entry points and call paths have been inspected and the prerequisite is absent, or `未特定` when the code or deployment configuration is insufficient to decide. Cite the positive implementation or the inspected scope supporting absence. If the implementation exists but exploitability depends on hosting, runtime behavior, or a guard that has not been observed, keep the attack-path verdict `未検証`; do not downgrade the implementation status. Conversely, an affected package with no matching implementation is not an established application finding. State the smallest safe observation that would settle any remaining uncertainty.

## Trace defenses

Read each relevant call path: input and headers, Proxy, route or Action, adapters, serialization, cache, response headers, and delivery proxy when applicable. Follow the attacker's bypass route, not just the intended UI route. Examples: direct Action invocation without visiting its page, cross-principal cache reuse, or a rewritten response after a reverse proxy. Read existing tests and deterministic CI results when available; report their full verdicts without lossy filtering. Do not run gates or modify source. If a runtime observation is needed but unavailable, name it as the smallest next check.

For every path, determine whether the defense executes on **that path**, whether another layer actually closes it, and which evidence confirms the result. A declared header, matcher, type, taint marker, or test name alone is not proof of runtime protection. Do not call an untested path safe. If a conclusion depends on unavailable hosting/CDN settings, mark it unverified and name the exact setting or response to inspect.

## Verify against a local backend

When `--runtime=local`, attempt runtime verification after the source trace. Find the backend counterpart from the supplied path or documented local setup; do not infer a checkout location solely from a remote repository name. Read that backend's own `AGENTS.md` and startup, fixture, health, and teardown instructions before launching it; obey its restrictions and the current filesystem permissions. This frontend's ordinary E2E setup uses `APP_API_MODE=mock`, so its result cannot establish backend authorization, cross-user separation, or live cache behavior. Use `APP_API_MODE=live` and the documented local environment instead. If there is no accessible backend checkout, no installed dependencies, no disposable test state, or no safe startup and teardown procedure, leave those checks `未検証` with the exact blocker; do not install tools or substitute mocks as proof.

Before starting services, identify unused explicit ports, each service's published bind address, test identities and their permissions, backend data-reset procedure, and the build-time and startup environment values. Bind the frontend to loopback. If the backend's documented local startup publishes more broadly, proceed only when the user has authorized starting that local backend, and report the bindings; do not silently change its Compose configuration or treat it as production. Start the backend and its documented local dependencies first; verify its health and the required API contract. Then start or build and start this Next.js app with the same live connection settings, using an explicit free port and matching public, auth callback, API, and media origins. Do not reuse or stop another worktree's processes. Keep logs and temporary observations under ignored `tmp/`, omit secrets, and stop only processes started by this audit in a guaranteed cleanup step. A backend that may write durable or shared data is not disposable until its owner documents isolation and reset. Reuse an already installed frontend dependency tree only after verifying its lockfile matches; record any nonstandard runtime mode needed to use it and do not treat that mode as production-equivalent.

For each source-backed risk that can be tested safely, prepare an expected-result pair and make bounded requests only to the locally controlled app and backend. Exercise the attacker's entry path as well as the normal path: for example, anonymous versus authorized access, two distinct test principals on the same cached resource, direct Action or Route Handler invocation, an allowed versus rejected image source, and the response headers before and after a local reverse proxy when one is part of the documented setup. Use only inert fixtures and reversible operations; skip mutation paths lacking isolated test data and reset. Record the request conditions and sanitized status, headers, body identity or cache behavior needed for the verdict. Never send working exploit payloads to production, third-party origins, or an unowned backend. A local result proves only the tested local topology; CDN and production runtime behavior stay `未検証` unless separately observed through authorized evidence.

## Return form

Report the scope, source-check date, installed versions, deployment assumptions, local backend and app startup/cleanup status, and the model received from the orchestrator. Give one row per relevant attack path with: attack sequence, applicability conditions, **implementation status and its source evidence**, local runtime observation or exact blocker, observed defense and evidence (`path:line`, test result, sanitized response, or advisory URL), attack-path verdict, impact, and next action. Show paths with confirmed risky implementations ahead of version-only candidates; do not merge several distinct implementations into a single family-level verdict. Use these attack-path verdicts:

- **成立**: Evidence shows the attacker can cross the boundary.
- **防御確認**: Direct observation or an existing deterministic result checked the attack path and the defense held.
- **現構成では条件外**: A required feature, version, or deployment condition is absent; state the re-evaluation trigger.
- **未検証**: Required source, deployment fact, or safe observation is missing; state the smallest next check.

Keep a second, separate field for **known advisory status**: affected / fixed / not applicable / unknown. Never turn `fixed` into `防御確認` for the broader attack class. Order findings by impact and reachable conditions, not advisory severity alone. Redact secrets, tokens, personal data, and working exploit values from anything shared; cite their location instead. Name every unexamined family and why it was omitted; return zero findings explicitly when appropriate. State whether the local runtime stage ran, what it established, that started processes were cleaned up, and that no tracked files were changed.
