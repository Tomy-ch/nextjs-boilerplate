---
name: new-env
description: "Introduce a typed environment setting in the configuration kernel."
---

# New Env

1. Confirm name, purpose, server/client visibility, type, default, validation and values per environment.
2. Inspect env/README.md and the schemas under src/config for the matching purpose.
3. Use placeholders for secrets and reject a secret behind NEXT_PUBLIC_.
4. Update the supported environment files and their table; if consumed by the app, update its purpose schema, typed accessor and environment wiring together.
5. Check missing/invalid values and run the build. Leave lint, the type check and the tests to CI. Follow `docs/playbook.md`, *Do not pre-run the gates*, on running tests and lint locally.
