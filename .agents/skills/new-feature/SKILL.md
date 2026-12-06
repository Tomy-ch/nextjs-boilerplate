---
name: new-feature
description: "Build a new Next.js screen from a confirmed direction."
---

# New Feature

1. Read the screen requirements, route spec conventions, owning READMEs and docs/playbook.md.
2. Confirm direction and route before generating a slice with pnpm gen feature.
3. For an existing slice continue from its stories.
4. Establish the screen states and accessibility expectations, then wire route and adapters against the actual contract.
5. Keep application logic with its owner.
6. Reconcile feature README, route spec and stories, generate the relevant tests with $scaffold-test, then use $settle-comments before proposing the two review passes.
