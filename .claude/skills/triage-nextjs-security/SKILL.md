---
name: triage-nextjs-security
usage-class: safety
description: >-
  Triage Next.js-specific attack paths against the current application and deployment, including cache poisoning, RSC and Server Actions, Proxy, routing, image optimization, and self-hosting. Use for 「Next.js 固有のセキュリティリスクを調べて」「攻撃手法から対策を確認して」「この構成で Next.js の脆弱性は成立する？」 or a whole-application Next.js security audit. Keep fixed historical attack patterns in scope for regression and configuration review. A user-selected, read-only subagent performs the investigation. Do NOT use for a diff review (impl-review), a dependency patch (dep-vuln-upgrade), or supply-chain publish scoring (supply-chain-triage).
argument-hint: '[--model=opus|fable|sonnet|haiku] [--scope=full|<path>] [--runtime=local|off] [--backend=<path>]'
---

# Triage Next.js Security

Select the investigation model, delegate the Next.js attack-path audit to a subagent that cannot edit source, and relay its evidenced Japanese report. By default, it also verifies relevant paths against a disposable local backend and a live-connected Next.js instance when both can be started safely. This skill changes no source or configuration.

A Japanese reference translation is available at SKILL.ja.md in this directory; load only this canonical file.

## When to Use

- The user requests a Next.js security assessment of a repository, deployment, or feature surface.
- The user asks whether a current advisory or fixed historical attack technique could occur here.
- The user wants to know whether controls stop the attacker's route, rather than whether a control appears in source.

## Contract

| | |
| --- | --- |
| **Owns** | Current-state, attack-path-based triage of Next.js framework and application boundaries |
| **Never** | Patch dependencies, change source, probe production or third-party systems, post findings, or substitute for a diff's `impl-review` |
| **Starts when** | A Next.js attack surface or whole application is named |
| **Stops when** | The worker returns supported verdicts or explicit evidence gaps for every relevant path |

## Do NOT use this skill for

- Reviewing only an implemented diff: follow `AGENTS.md` Review Phase Protocol and `impl-review`.
- Applying a named advisory's dependency fix: use `dep-vuln-upgrade`.
- Scoring whether a new package publication is compromised: use `supply-chain-triage`.
- A generic web security checklist without a Next.js mechanism.

## Step 0. Select the worker model

Read `--model` if provided. Otherwise ask the user with `AskUserQuestion` which model should run the audit: **`opus` (recommended for the deepest investigation)**, `fable` (independent perspective), `sonnet` (balanced cost and speed), or `haiku` (lightweight). Put `opus` first and preselect it. If the user accepts the default, use `opus`; never silently substitute another model. These are model aliases, so the runtime selects the current release in that family. Do not apply `impl-review`'s reviewer-versus-implementer model rule: this audit is not a review of the current model's change.

Resolve `--scope` or the scope in the user's request. Default to `full` when the user asks about the application generally. State the scope given to the worker; do not narrow a whole-application request to one diff. Resolve `--runtime=local|off`, defaulting to `local`. Pass an explicit `--backend=<path>` if supplied. A missing backend path does not silently switch the audit to mock mode: the worker discovers a documented local counterpart or reports the runtime stage as unverified.

## Step 1. Dispatch the investigation

Launch one `nextjs-security-auditor` subagent with the selected model passed explicitly as the `Agent` tool's `model` parameter. Pass the repository root, scope, runtime mode, optional backend path, the user's concrete question, and any known deployment facts. Tell the worker to read `prompts/audit-nextjs-security.md` and perform that procedure. The agent definition supplies a `sonnet` fallback to satisfy repository conventions, but the selected model overrides it on every invocation. Do not perform a duplicate audit in the orchestrator.

The worker is read-only on source and configuration. It may inspect source, existing test and CI results, local documentation, and current primary advisories. In `local` mode it may start a documented disposable backend and the Next.js app, send bounded test requests to loopback, and shut down only processes it started. It does not install dependencies, run repository gates, edit tracked files, or send traffic to production or third-party targets. If a local counterpart, disposable test identities, or safe teardown is unavailable, record the blocked runtime checks as `未検証` and continue source triage. A missing deployment fact becomes `未検証`, not a guessed pass. If the worker cannot access current advisories, preserve that limitation in the result.

## Step 2. Check and return the result

Check the returned report against the output contract in `prompts/audit-nextjs-security.md`: relevant attack families considered, the risky implementation or prerequisite for each path checked in source, local runtime startup and cleanup or a named blocker, observed requests and responses or a named gap for each testable path, separate implementation, advisory, and attack-path status, and re-evaluation triggers for currently absent paths. A version-only advisory inventory or a generic control checklist is incomplete. If a relevant implementation, required family, or available local runtime check is silent, send a focused follow-up to the same worker on the **same selected model**; do not fill the gap by inference. Return the worker's report in Japanese, name the model used and any unexamined scope, and state that no source files were changed.

## Verification

Confirm the `Agent` call used the selected model, the worker read the single criteria file, no subagent modified tracked files, every process started for local verification was stopped, and each reported attack path has a source-backed implementation status distinct from its advisory and exploitability verdicts. The report must not equate a fixed advisory with a defended attack class or a mock-only result with a live-backend observation. Remediation belongs to the owning workflow when the user requests it.
