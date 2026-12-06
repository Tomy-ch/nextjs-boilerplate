---
name: canonicalize-doc
description: "Create or synchronize an English canonical document and its Japanese mirror."
---

# Canonicalize Doc

1. Confirm the exact pair(s) and direction in one question.
2. Check ADR 0140's exclusions and generated attributes.
3. Read only the approved pairs, preserve code, tables and heading levels, and resolve links from each output directory.
4. Keep YAML on the English canonical; give the Japanese mirror its prescribed three-line note linking back.
5. For AGENTS only the mirror may be written by this skill.
6. Compare headings and links and run Markdown formatting on the changed paths.
