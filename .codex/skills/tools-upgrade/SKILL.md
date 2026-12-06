---
name: tools-upgrade
description: "Review and update tools pinned in mise.toml."
---

# Tools Upgrade

1. Read every [tools] entry in mise.toml, retaining its backend and exact key.
2. Resolve that backend's cooldown from the owning security policy and confirm any override.
3. Compare installed, pinned and latest eligible releases using upstream release dates; separate held and unresolved tools with reasons.
4. Present the exact update set for approval, change version literals only, then install only approved versions when authorized.
5. Verify resolution and executable versions.
6. Treat an update to mise itself separately.
