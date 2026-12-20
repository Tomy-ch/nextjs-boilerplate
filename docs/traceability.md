# Traceability

**A list of what each decision is protected by.** It is a tally, not a decision — the enforcement of each
item is held by each decision in the [ADRs](adr/README.md), each line of the [implementation rules](rules.md),
and the issues of implementation tasks. This is where they are lined up, to see **whether the ones that end
in "prose only" have been settled**.

**Do not write new rules here.** If you want to, it is a decision, so put it in the document that owns it
([0066](adr/0066-decision-enforcement-pairing.md): the tally holds no decisions).

## Why Tally

Whether a decision written in prose has been kept is unknown unless someone rereads it. Counting what
machines check together with what they do not makes **how well things are kept overall visible to no one**.

The point of counting them separately is not to reduce prose. It is to **separate what may stay prose from
what has been forgotten to mechanize**. The former carries a reason; the latter has work remaining.

## Rules (`docs/rules.md`)

A section header's `> Rationale: …; enforced via …` states which machine checks that section. Only a rule not
covered by its section header's means states for itself, on the spot, whether it can be mechanized
([0066](adr/0066-decision-enforcement-pairing.md)).

**The next part is generated. Do not edit it by hand.** `pnpm docs:tally` writes it out from `docs/rules.md`,
and `scripts/rules-tally.gate.test.ts` fails when it goes stale ([0068](adr/0068-rule-reference-stability.md)).
Hand-counted numbers are not placed here because **later readers cannot verify them**.

<!-- generated: rules-tally -->

**21 sections, 256 rules.**
Of these, 18 sections name a mechanical means in their header, and 32 rules state their own verdict.

| Verdict | Count |
| --- | --- |
| not mechanizable | 26 |
| partly mechanizable | 2 |
| mechanizable | 4 |

### 6 rules with work remaining

| Section | Rule | Verdict |
| --- | --- | --- |
| [Rendering and Caching](rules.md#rendering) | Invalidate only the routes that actually render the data that mutation changed. | partly mechanizable |
| [Layout and Bands](rules.md#layout) | Do not branch a component's contents on the band (viewport). | mechanizable |
| [Layout and Bands](rules.md#layout) | Do not branch a screen's skeleton on the container's width (container query). | mechanizable |
| [Comments and Documentation](rules.md#comments) | Named functions get TSDoc, with tags aligned by the following rules. | partly mechanizable |
| [Comments and Documentation](rules.md#comments) | The side that survives the sample purge carries the subject's vocabulary neither in names nor in contents. | mechanizable |
| [Workflow and Agents](rules.md#workflow) | Do not use git operations that discard uncommitted work irrecoverably. | mechanizable |

<!-- /generated: rules-tally -->

**Do not mix "not mechanizable" with "mechanizable".** The former has no road; the latter has a road that
no one has walked. Mixing them buries what would be done by doing it under "cannot be done".

**Where to mechanize, and why it is not being started now, are held by the rule side.** Copying them here
makes double bookkeeping ([0066](adr/0066-decision-enforcement-pairing.md): the tally holds no decisions).

**The tally records work remaining.** Mechanical enforcement is added through the rule that owns the decision.

## ADR

ADR enforcement is assessed from the decision and its prohibitions. Its location varies among documents
(see *Locations are scattered four ways* below).

**The unit of decision is one bullet line in each ADR's `## Prohibitions`.** An ADR without prohibitions
([0059](adr/0059-i18n-strategy.md) / [0060](adr/0060-pwa-strategy.md); both exclusions) counts the
first bullet of `## Decision` as one. Picking decisions out of the body prose is not adopted as a way of
counting — how much to read as one decision varies by who counts, and no one can reproduce the same number.
Counting lines, anyone who counts the bullets of `## Prohibitions` arrives at the same population.
**Decisions that exist only in the body and are not carried into the prohibitions are not in this
population.**

### Verdicts Attached to Lines

Check the verdict at the end of each prohibition line. When it is absent, follow the enforcement
locations below to see whether a rule or check already covers it.

**A decision not to adopt has no enforcement.** As with "do not bundle Docker" and "do not bundle an i18n
library", not having adopted it is itself the state; a change that overturns it appears in the diff as an added
dependency or file and comes with a revision of the ADR. Growing a machine to guard it leaves nothing for it to
catch. **A prohibition on behaviour inside an adopted mechanism** (do not use npm, do not import across
layers) is not a decision not to adopt, even though it is written in the negative.

### Decisions with work remaining

Look for prohibitions that describe a possible check and state that no rule exists. This covers the
mechanizable side of "mechanizable" and "partly mechanizable" among the prose verdicts, and those remainders
of lines where a machine catches part whose shape can be written. It is the state of a road that no one has
walked, and searching the prohibitions in `docs/adr/` for "there is no rule" lists them. **Where to mechanize
and the shape are held by the line.** Copying them here makes double bookkeeping
([0066](adr/0066-decision-enforcement-pairing.md): the tally holds no decisions).

### Placement Deviations

What the ADR does not state itself and a `rules.md` section header takes on. This departs from
[0066](adr/0066-decision-enforcement-pairing.md)'s requirement that enforcement be written in the same place
as the decision, but **writing it back would create double bookkeeping**, so it is not simply a matter of
fixing it either.

### Locations are scattered four ways

[0066](adr/0066-decision-enforcement-pairing.md) leaves the format to each document. As a result,
enforcement appears in one of the following forms.

| Form | Example |
| --- | --- |
| `Enforcement:` written directly in the body | [0040](adr/0040-runtime-communication-seam.md) (all 9 decisions; the only complete example that also writes, for prose, whether it can be mechanized), [0032](adr/0032-state-management.md), [0069](adr/0069-git-workflow.md) |
| An `## Enforcement` section | [0008](adr/0008-frontend-responsibility.md) |
| A table of how far machines reach | [0012](adr/0012-app-layer-elements.md) |
| "Machine enforcement is held by ~" in running text | [0073](adr/0073-claude-skills-operations.md), [0052](adr/0052-performance-budget.md) |

**They cannot be counted by matching spelling.** When recounting, read the body.

## Implementation Tasks (Issues)

The implementation task template requires an enforcement field. The GitHub web form enforces its presence.
A task created with `gh issue create --body-file` must include the field in its body.

- `.github/workflows/issue-field-lint.yaml` checks the issue body on creation and edit, and comments on missing fields.
- `make issue-field-lint` checks open implementation tasks in bulk.

Check open tasks before implementation. The checks apply to the issues in the repository where they run.

## Where machines are known not to reach

The element split of `app` differs, row by row, in how enforcement reaches it. The table is held by
[0012](adr/0012-app-layer-elements.md), and `APP_ELEMENTS` in `architecture.ts` enforces **the part that can be
written as a set of `import` targets**. Two things that cannot be written remain.

- `server config` and the public `NEXT_PUBLIC` constants live in the same `config` kernel
- The restriction on `observability` / `config` for `route-segment` is not "what may be imported" but
  "**how it may be used**"

Neither is a shortfall of implementation; they cannot be expressed by whether an import is allowed. **They are
covered by the per-layer architecture audit `arch-check`, and the shape of the judgment is held as rows in the
*Audit Criteria* of [`src/app/README.md`](../src/app/README.md) and
[`src/config/README.md`](../src/config/README.md).** The audit is not a deterministic check and does not
become a gate that returns green.

## What this list does not answer

- **Whether the stated enforcement is sound.** Only the presence of the field is checked. That "tests" is
  written but no test exists cannot be told here (on the [implementation rules](rules.md) side, the accuracy
  lens of `doc-reviewer` checks it)
- **Whether the judgment that something may stay prose is right.** It checks only as far as whether a reason is
  written
- **Whether a single rule can be named.** What can be pointed at goes only down to the section; a rule's
  summary is a quotation recopied on every generation, not an identifier
  ([0068](adr/0068-rule-reference-stability.md)). Only the section anchors keep their target, and their
  existence is checked by `scripts/doc-links.gate.test.ts`
- **How many ADR decisions are covered by each form of enforcement.** Counting prohibition lines gives the
  population. Classifying their enforcement requires reading the ADR bodies.
