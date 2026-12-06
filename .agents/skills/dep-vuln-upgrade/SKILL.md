---
name: dep-vuln-upgrade
description: "Update npm packages named by a security advisory."
---

# Dep Vuln Upgrade

1. For each advisory identify affected versions, the dependency path and smallest fixed release within the major.
2. Resolve direct dependencies through their exact package.json pin, transitive ones through an override compatible with the parent range.
3. Check the package-manager age and trust controls; send flagged candidates to $supply-chain-triage.
4. Ask separately about major jumps, out-of-range overrides, suppressions and policy exemptions.
5. Regenerate the lockfile, verify resolved versions and rerun the advisory check.
