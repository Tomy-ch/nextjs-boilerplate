---
name: all-version-upgrade
usage-class: lifecycle
description: >-
  Inventory and refresh every directly declared version in this Next.js repository: mise-managed
  runtimes and tools, both pnpm importers, pinned GitHub Actions, and managed container images.
  Use when the user wants all currently upgradeable versions considered together, including
  Dependabot npm/Actions PRs, or asks for a whole-repository version bump ("全バージョンを一括更新").
  Apply the repository's cooldown and supply-chain rules, obtain an exact adoption decision, and
  route each approved change through its owning procedure. Do not use for one named vulnerability
  (`dep-vuln-upgrade`), one Node runtime (`node-upgrade`), or one pin family (`actions-pin`).
---

# All Version Upgrade

Coordinate one version-refresh decision across the repository's independent pin systems. The
English file is canonical; `SKILL.ja.md` is the human-facing translation. Present every question,
plan, and report in Japanese. Display choices by number, with the recommendation first:
`1. (推奨) ...`.

## When to Use

- A periodic whole-repository refresh of declared versions.
- A request to compare or incorporate several Dependabot updates together with tool and image pins.
- A request to decide every currently upgradeable version under the repository's cooldowns.

## Do NOT use this skill for

- One advisory-named vulnerable dependency: use `dep-vuln-upgrade`.
- One deliberate Node.js runtime move: use `node-upgrade`.
- One Actions pin refresh: use `actions-pin`.
- Adding a new dependency or changing application behavior: use the normal implementation process
  and ADR 0004's adoption decision.

## Step 0. Read authority and establish a branch

Read `AGENTS.md`, `docs/rules.md`, ADR 0001, 0003, 0004, 0110, 0150, 0153, and the owning skills
for the surfaces present. Read the relevant README for every directory that may be changed. Resolve
the live numeric `release/*` base with `make -s base-branch`; an existing PR's `baseRefName` takes
precedence. Work on a feature branch, never a release branch. Inspect the worktree before writing so
unrelated changes remain outside this operation. Do not install a machine toolchain yourself.

Discover pin locations from the current tree and the pinners' scanners. Do not assume the examples
below are exhaustive. Treat a resolver failure or missing release metadata as unresolved, not as
permission to use an unverified latest version.

## Step 1. Inventory direct versions and the current security baseline

Record the current exact declaration and source path for each surface:

| Surface | Direct declaration | Owner |
| --- | --- | --- |
| Runtimes and tools | `mise.toml` `[tools]`, plus mise's own pin in the setup action | `node-upgrade`, `tools-upgrade`, `repo-ops` |
| npm packages | Every workspace `package.json` importer | ADR 0004, pnpm |
| GitHub Actions | Every external `uses:` tag comment | `actions-pin`, `.github/actions-pin.toml` |
| Managed images | Image tags discovered by `scripts/images-pin` | `make images-pin-*`, `docker/images-pin.toml` |

The package lockfile's transitive entries and SHA/digest lock entries are resolved results, not
independent direct candidates. Exclude prereleases and downgrades. For each direct pin, find the
newest stable upstream version, its publication time, and the newest stable version that passes the
applicable window. A fresh latest version must not hide an older eligible version. Check all npm
lockfiles for known vulnerabilities before updating; include unchanged files so the final scan can
distinguish inherited findings from introduced ones.

A version outside its cooldown window is eligible for the ordinary adoption plan without
`supply-chain-triage` or a cooldown exception. Propose the newest such version even when a newer
stable release is still inside the window. The exact adoption-plan confirmation still decides
whether to update that eligible version.

Read the actual gates this run: `pnpm-workspace.yaml` (`minimumReleaseAge`, exact dated exclusions,
and trust policy), ADR 0110 and `.makefiles` tool windows, and the Actions/image pin resolver
defaults. Dependabot's PR-opening cooldown is not the adoption window. A language runtime is
exempt only where ADR 0110 says so. If a candidate is already fixed by an advisory, apply
`dep-vuln-upgrade`'s smallest-safe-fix rule before considering a blind latest bump.

## Step 2. Classify and offer fresh-version triage

Produce a Japanese inventory with current, newest stable, newest eligible, publication and
eligibility dates, governing gate, and one disposition: `eligible`, `fresh`, `current`, `held`, or
`unresolved`. State the reason for every hold. Include candidate majors even when this run cannot
place them in a combined PR.

Offer a numbered selection of fresh exact artifact versions for `supply-chain-triage`, deselected
by default. Run that read-only skill only for the selected versions. Its evidence score never
authorizes adoption. Keep unselected fresh versions on hold; do not set a global zero-day window.

## Step 3. Obtain one reviewable adoption plan

Write an ignored `tmp/version-upgrade/plan.md` naming the base and HEAD, observation time, current
and exact target versions, files, release evidence, cooldown and expiry, compatibility concerns,
expected lockfile changes, and checks. For Actions and images, include the exact resolved SHA or
digest before proposing early adoption. Separate the choices:

1. Compatible, cooldown-eligible same-major changes, itemized as one recommended group. A `0.x`
   minor change is compatibility-sensitive and does not enter this group without release-note review.
2. Major changes, compatibility-sensitive `0.x` minor changes, and runtime-line changes, each
   selectable separately. ADR 0004 requires each npm major in its own PR, with breaking changes
   quoted in that PR body.
3. Fresh versions that the user chose to triage, each deselected by default and carrying the exact
   exception and triage result.

Ask the user to approve the exact set before writing version declarations. A numeric answer maps
only to the displayed numbered choices. A broad request to upgrade does not approve an unnamed
candidate, a new dependency, a cooldown exception, or a later change in target version. Refresh
and ask again if a target, publication evidence, declaration, SHA/digest, or base changes.

## Step 4. Apply the approved set through its owners

Follow each owning skill's procedure and confirmation contract. The consolidated plan is context
for those skills, not permission to skip a question their own body still requires. Use
`tools-upgrade` for mise tools, `node-upgrade` for Node, `actions-pin` for external Actions, and
the documented `images-pin` resolver/apply/check targets for managed images. Mise itself follows
the `repo-ops` runbook. For npm direct pins, use pinned pnpm and ADR 0004's exact-version rule;
regenerate `pnpm-lock.yaml` through pnpm, never by hand.

Keep each version family in its own coherent change. Do not mix an npm major with other feature
changes or with another npm major in one PR. Do not change application behavior, workflow inputs,
or container configuration only to make a bump pass; surface that as a separate decision. Do not
edit generated source. Do not relax a cooldown or trust policy for an unapproved artifact.

Review all indirect package changes after resolution. If the resolver introduces a fresh,
unapproved transitive version, a new direct dependency, or an unexpected execution permission,
stop that item and present the exact finding rather than transferring approval from its parent.

## Step 5. Verify and report

Scan the final complete lockfile graph for vulnerabilities and cooldown or trust-policy violations.
Compare it with the baseline. Check the affected pin and cooldown rules and a frozen install.
Use targeted checks for changed files as needed; the hooks and CI own the full build, type, lint,
test, and workflow verdict under `docs/playbook.md`. Follow this checkout's `make ai-<target>`
convention. A check that did not run is not a pass.

Report adopted, held, unresolved, and residual-vulnerability items with exact versions and reasons,
plus the lockfile and CI status. State when each held fresh version becomes eligible. Do not stage,
commit, push, or open a PR in this skill; use `commit` and `submit-pr` if separately requested.
