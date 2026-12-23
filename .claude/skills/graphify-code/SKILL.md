---
name: graphify-code
usage-class: situational
description: >-
  Generate or refresh NJBP's local AST graph and export its node and edge JSON.
  Use on requests to build the code graph, get node counts, or prepare structural query artifacts.
---

# Graphify Code

Generate the code graph in the current worktree with the Graphify version pinned in `mise.toml`.

## When to Use

Use when asked to build or refresh the local code graph, produce the split JSON, or fetch the shared
graph. For the shared graph, run `make ai-graphify-fetch` and read `tmp/ai-logs/graphify-fetch.txt`
for the path to pass to `--graph`. Read the source commits from the metadata beside the graph.

## Do NOT use this skill for

Semantic extraction, model-based community naming, or installation. Treat those as separate work.

## Step 1. Generate the graph

Confirm the target worktree and note HEAD and local changes. Run `make ai-graphify-update` in that worktree.

## Step 2. Export the graph

Run `make ai-graphify-export`. The [Make reference](../../../.makefiles/README.md#graphify) lists the generated files.

## Verification

Run `make ai-graphify-check`. Report node and edge counts, extraction warnings, and the recorded commit
compared with HEAD. State when the extraction included local changes. Keep the outputs in the worktree.
