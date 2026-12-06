---
name: design-export
description: "Build this repository's design-system bundle and deliver its catalog, tokens and component registry to a named external design tool. Use for design review or transfer, not for editing components or importing tool output."
---

# Design Export

1. Read ADR 0055 and the design-system ownership documents. Resolve the destination and whether the user wants the whole system or named components. If no destination is chosen, produce the bundle and stop before delivery.
2. Run `pnpm build-storybook`, then `pnpm design:bundle`. Verify `tmp/design-bundle/` contains `catalog.md`, `tokens.css` and `r/*.json`. The bundle is derived and gitignored; never commit it.
3. For a file-reading assistant, give `catalog.md` first, `tokens.css` when visual tokens matter, and only the relevant registry items. State that its output is a design proposal. For Figma, use the available Figma plugin skills to translate these artifacts into variables and components; confirm the file and proposed write before changing a shared design file. Do not claim a transfer occurred until the destination accepted it.
4. Report the bundle path, component count, destination, files actually delivered and any missing visual evidence. The bundle has source and stories, but no rendered screenshots. This skill never writes design-tool output back into `src/` or changes components.
