---
name: graphify-code
description: Generate and validate NJBP's local AST graph and its node and edge JSON exports. Use when asked to build or refresh the code graph, get node counts, or prepare local graph artifacts for structural queries.
---

# Graphify Code

- For the shared graph, run `make ai-graphify-fetch`. Read `tmp/ai-logs/graphify-fetch.txt` for the path to pass to `--graph`. Read the source commits from the metadata beside the graph.
- Use the requested NJBP worktree. Check its HEAD and working tree before extraction.
- Run `make ai-graphify-update` for local AST extraction with the Graphify version pinned in `mise.toml`.
- Run `make ai-graphify-export` and `make ai-graphify-check` to generate and verify the split JSON under `graphify-out/`.
- Report the extraction's warnings, the counts in `graphify-out/metadata.json`, and its recorded commit compared with HEAD. When the tree had changes, state that the graph includes the working tree.
- Semantic extraction, community labels, external services, and installer changes require a separate request. Keep the generated files local.

See [the Make reference](../../../.makefiles/README.md#graphify) for the output files.
