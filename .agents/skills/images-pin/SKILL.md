---
name: images-pin
description: "Refresh digests for managed tool images under the repository's quarantine policy."
---

# Images Pin

Read the managed-image section of .makefiles/README.md and the resolver source. Inventory managed tags and the current lock, confirm the proposed tags and cooldown, then run the documented resolve, apply and check targets using the repository's AI wrappers. Inspect the lock and caller diff. Preserve credentials and the release-age gate.
