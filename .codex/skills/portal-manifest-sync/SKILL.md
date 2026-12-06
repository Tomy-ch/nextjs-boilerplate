---
name: portal-manifest-sync
description: "Reconcile portal manifest entries with canonical documentation."
---

# Portal Manifest Sync

1. Resolve audit-only or apply mode.
2. Run pnpm portal:guides and pnpm portal:docs, collect their diagnostics and compare the manifest entries with canonical README paths and sidebar placement.
3. For uncatalogued READMEs use $readme-review for editorial criteria.
4. Propose individual additions, moves or removals with source, destination and reason.
5. After approval edit the source manifest, rerun both generators and report outstanding warnings.
6. Never hand-edit generated pages.
