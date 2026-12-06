---
name: submit-pr
description: "Prepare, confirm and publish a Japanese pull request."
---

# Submit Pr

1. Check auth, current branch, clean status and existing PR.
2. Use the PR base when present or the live release resolver for a new PR; reconcile the base without rewriting history.
3. Offer implementation and test review separately with reasons.
4. Compose the Japanese title and body from the complete diff and .github/pull_request_template.md.
5. Show base, head, title, body and draft/ready choice for approval; for an existing PR respect the confirmation required by AGENTS.md.
6. Push the explicit feature branch with the pre-push hook and secret scan enabled. If a check fails, report its verdict, resolve its cause and retry through the same hook.
7. Create the PR or verify the existing one; update its text only when authorized.
8. Read the actual URL and base and mark prOpenedAt after creation.
