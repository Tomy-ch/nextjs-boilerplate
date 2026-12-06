---
name: context-map
description: "Document how a feature translates data at its boundaries."
---

# Context Map

1. Read docs/design/context-map.md and the selected features.
2. Trace each actual counterpart from the consuming code through its adapter to the contract.
3. Count by counterpart, cite both sides, and derive whether translation is required from architecture.ts.
4. Ask the user about organizational ownership the code cannot establish.
5. Update only the map, keep unknown ownership explicit, then synchronize its mirror with $canonicalize-doc.
