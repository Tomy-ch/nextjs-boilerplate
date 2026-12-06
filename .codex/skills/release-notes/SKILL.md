---
name: release-notes
description: "Draft Japanese release notes from the selected Git range."
---

# Release Notes

1. Confirm the remote starting tag and new version.
2. Refuse to overwrite an existing `.github/release/<version>.md`.
3. Inspect the complete commit range, diff and dependency changes and compare the existing release-note format.
4. Group user-visible changes, fixes, compatibility impact and verification instructions; distinguish internal tooling.
5. Preview the Japanese note, obtain approval, write and format it, then verify the version, range and paths.
6. Publishing a release is a separate action.
