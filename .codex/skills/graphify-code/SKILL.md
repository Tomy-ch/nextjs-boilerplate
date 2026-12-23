---
name: graphify-code
description: Use NJBP's Graphify graph to locate callers, references and change impact, or generate, refresh and validate its local AST graph and JSON exports.
---

# Graphify Code

## Find structural relationships

For the shared graph, run `make ai-graphify-fetch`. Read `tmp/ai-logs/graphify-fetch.txt` for the path to pass to `--graph`. Read the source commits from the metadata beside the graph.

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

## Generate and validate a local graph

- Use the requested NJBP worktree. Check its HEAD and working tree before extraction.
- Run `make ai-graphify-update` for local AST extraction with the Graphify version pinned in `mise.toml`.
- Run `make ai-graphify-export` and `make ai-graphify-check` to generate and verify the split JSON under `graphify-out/`.
- Report the extraction's warnings, the counts in `graphify-out/metadata.json`, and its recorded commit compared with HEAD. When the tree had changes, state that the graph includes the working tree.
- Semantic extraction, community labels, external services, and installer changes require a separate request. Keep the generated files local.

See [the Make reference](../../../.makefiles/README.md#graphify) for the output files.
