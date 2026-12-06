---
name: actions-pin
description: "Update GitHub Actions references using the repository's release-age policy."
---

# Actions Pin

1. Read the workflow and composite action references together with .github/actions-pin.toml.
2. Default to the current major and a 14-day window.
3. For each target major prefer an aged moving major tag, then its newest aged exact release, otherwise hold.
4. Compare upstream inputs on major changes and present the tag, SHA, age and reason per action.
5. After approval edit the version comments and run the actions-pin-resolve, actions-pin-apply and actions-pin-check targets through the repository AI wrappers.
6. Investigate moved tags individually before considering an exception.
