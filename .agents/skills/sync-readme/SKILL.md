---
name: sync-readme
description: "Update a README inventory to match the current tree."
---

# Sync Readme

1. Compare the target canonical README's structure and inventory with tracked files and the owning directory rules.
2. Resolve moves and renames, exclude generated artifacts and preserve the author's design judgments and prose.
3. Preview structural drift, edit only supported rows or links, verify paths and heading structure, then pass the exact pair to $canonicalize-doc and format the touched files.
