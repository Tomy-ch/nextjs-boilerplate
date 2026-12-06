---
name: resolve-merge
description: "Resolve a base merge using each file type's owning procedure."
---

# Resolve Merge

1. Resolve the original PR base, inspect local changes and the merge state.
2. Use the documented base-merge target if the merge has not begun.
3. Enumerate every unmerged path.
4. Restore generated outputs through their owning generators, reconcile lockfiles from manifests and resolve mechanical metadata using its source.
5. Ask on competing semantic edits, history rewrites or unclear ownership.
6. Recheck derived artifacts even after a clean merge; inspect git status and the complete unresolved list before handing off.
7. In dry-run only classify paths.
