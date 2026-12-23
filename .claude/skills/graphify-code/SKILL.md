---
name: graphify-code
usage-class: situational
description: >-
  Locate NJBP callers, references and change impact with Graphify, or generate and refresh
  its local AST graph and export its node and edge JSON.
---

# Graphify Code

Generate the code graph in the current worktree with the Graphify version pinned in `mise.toml`.

## When to Use

Use to investigate structural relationships, build or refresh the local code graph, produce the
split JSON, or fetch the shared graph. For the shared graph, run `make ai-graphify-fetch` and read `tmp/ai-logs/graphify-fetch.txt`
for the path to pass to `--graph`. Read the source commits from the metadata beside the graph.

## Investigate structure

Use the graph to locate callers, references and transitive impact. Run `graphify affected "<symbol>"`
for impact, or `graphify query "<question>"` for relationships, with `--graph` pointing to the
chosen graph. Verify the locations with `rg` and the owning documentation.

- Use `rg` for exact text and claims of absence. State the paths searched for a claim of absence.
  Graph queries can truncate results.
- Open the canonical document when its text is needed, especially for documents absent from the
  graph. AST-only snapshots can omit Markdown. Check the metadata for the extraction mode and
  the document layer's recorded commit.
- For uncommitted changes, inspect `git diff` and search the current files with `rg`. The shared
  graph reflects a published commit. A local graph includes edits that were present during
  extraction.

## Do NOT use this skill for

Semantic extraction, model-based community naming, or installation. Treat those as separate work.

## Step 1. Generate the graph

Confirm the target worktree and note HEAD and local changes. Run `make ai-graphify-update` in that worktree.

## Step 2. Export the graph

Run `make ai-graphify-export`. The [Make reference](../../../.makefiles/README.md#graphify) lists the generated files.

## Verification

Run `make ai-graphify-check`. Report node and edge counts, extraction warnings, and the recorded commit
compared with HEAD. State when the extraction included local changes. Keep the outputs in the worktree.
