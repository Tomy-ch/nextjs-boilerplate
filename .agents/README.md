# `.agents/`

Holds **agent assets that are not assistant configuration**. The files here are not meant to be read through
— they are state that a machine writes and a machine reads back.

`.claude/` / `.codex/` / `.cursor/` / `.gemini/` are where the **configuration** handed to each assistant lives.
What lives here is not configuration but **the results of work** — records a machine writes and leaves for the next machine that reads them.
The two differ in reader and in lifetime. Configuration stays; a record disappears on the day the question it answered closes. Mixing them in one place means
that removing a record touches the configuration along with it.

| Path | Contents |
| --- | --- |
| `closed-loop/` | Marks for development windows. See below |
| `cluster/` | The hash of each file that the cluster skills share with other repositories. `scripts/skill-lint` checks the files against it. It arrives together with them, so do not edit it here |
| `doc-router/` | Names the document that governs the path about to be edited. See below |
| `private/` | Machine-local index (untracked). A regenerable cache; losing it costs nothing. What goes here follows how [0080](../docs/adr/0080-agent-environment-loop.md) allocates where state lives (only a regenerable cache is kept machine-local) |

## Common Conventions for the Mechanisms Here

Assistant hooks call the shell scripts in `closed-loop/` and `doc-router/`.

- **Write them in shell and put the main body in `scripts/`.** Being called from a hook, they must always answer immediately and run before
  dependencies are installed, so they fall under the exception in [0078](../docs/adr/0078-script-structure.md) that keeps
  hook-invoked tools in shell. What lives here is only **the launch discipline** (never block, never run twice,
  accept the hook payload); work that needs a reader, such as tallying or sending, is held by
  `scripts/<tool>/` as TypeScript.
- **Never block.** The hook path always ends with `exit 0`. The verdict is advice to whoever is about to edit;
  returning non-zero turns the advice into a refusal of the edit. **Every failure path degrades to "do nothing"** —
  a missing tool (`node` / `pnpm` / `gh`), an unreadable payload, a lock that cannot be taken: none of them
  brings down the session. The direction of degradation is decided by "can a miss be picked up next time, can a misfire be undone".
  Failing to rotate a window merely mixes two pieces of work into one window, but rotating by mistake breaks the window that was open.
  Failing to send is picked up by the next start, but hanging stops the work.
- **Wiring checks that the executable exists first.** Calls in `.claude/settings.json` and `.lefthook.yaml`
  are written as `test -x <path> && <path> ... || true`. Deleting the whole directory does not break
  the wiring, and removing a mechanism takes two points: "the directory" and "the wiring line".
- **The envelope of the returned text is owned by [`docs/rules.md`](../docs/rules.md#workflow).**
  Spellings that come from the repository (file names, ledger values, routing-table rows) are made to declare themselves data, control characters are dropped and
  they are flattened to one line, and the single sentence that acts as an instruction is placed after the data as fixed text the tool itself wrote. JSON escaping
  guarantees only that the envelope does not break.
- **Do not parse the payload JSON in shell.** Parsing is handed to `node` — `mise.toml` pins it,
  so it is always present while you work in this repository. Relying on an unpinned tool (such as `jq`) means that
  in an environment without it only the degradation happens, and nobody notices. The path being edited is `tool_input.file_path` /
  `notebook_path`; Codex's `apply_patch` carries several files in one `command` string, so it is taken
  from the `*** Add|Update|Delete File: <path>` lines.
- **Normalize path keys to repository-relative.** An absolute path comes from a hook and a relative path from the shell, and
  both must reach the same key. An absolute path is cut not by the prefix of the script's own REPO_ROOT but by
  **the working tree that holds that path** (the one `git rev-parse --show-toplevel` answers, whose `--git-common-dir`
  matches). Worktrees also live under REPO_ROOT (`.claude/worktrees/<name>/`), so
  cutting by prefix leaves `.claude/worktrees/<name>/` in the key, and a recorded file answers as not yet swept.
  A path about to be created has no directory yet, so it answers with the nearest existing ancestor. A path belonging to
  no working tree is not relativized; it is simply out of scope.
- **Take mutual exclusion with `mkdir`.** It is atomic on every POSIX file system and does not need `flock`, which macOS lacks.
  Waiting is bounded and then gives up — a lock left by a stopped process must not freeze the hook.
  On paths launched with a double background `( ... & )`, the `EXIT` trap does not run, so there a stale lock is
  taken over by age (a leftover lock is permanent, and silently stops everything).
  **A lock whose holder can be killed carries its own holder and time.** `marks.sh` keeps one marker directory inside its
  lock directory and passes it on by rename. That single step acquires, releases or takes over the lock, and a marker older than 60 seconds
  can be taken over. The holder writes the pointer, the windows and their marks inside its marker and renames them out, so a holder
  that lost the marker can no longer change any of them. Read-modify-write of a shared single file (the pointer to the current
  window, the sent index) is done under the lock, and a replacement is written to a temporary file and
  `mv`'d within the same directory (for `marks.sh`, out of its marker).
- **Each file states its own schema and how to add to it in its header.** It is not repeated here — a reader who needs the schema
  already has that file open, and writing it twice drifts.

## `closed-loop/`

Marks **the boundaries between phases of a development window**. What a window is, and why it is neither a session, a commit, nor a PR, is
owned by [0081](../docs/adr/0081-development-window-as-feedback-unit.md); what it is measured for is owned by
[0080](../docs/adr/0080-agent-environment-loop.md).

| File | Role |
| --- | --- |
| `marks.sh` | Marking. Opening and closing windows, and recording phase boundaries |
| `send.sh` | Launches sending. Hands windows that are closed but not yet delivered to an issue |

**A phase boundary exists nowhere except in the workflow that crossed it.** The record keeps every exchange, but
does not know **which phase an exchange belonged to**. So the side that crosses it does the marking — the session hook
(`.claude/settings.json` and `.codex/hooks.json`), the git hook (`.lefthook.yaml`), and the skill itself (calling `marks.sh <name>` within the
`SKILL.md` procedure). The reading side (`scripts/closed-loop/`) does not mark.

Marks land in `tmp/closed-loop/` (untracked). **One file per name, one epoch per line, always appended** —
the reading side can take whichever of the first line, the last line, or the line count the question needs, so **there is no need to decide in advance
which marks may repeat**. Files are split per name because marks are appended from several processes (a git hook firing
mid-session, two sessions sharing one checkout), and appends to a single file
interleave their writes. One epoch per line can be compared without parsing, read from any language, and
has no timezone to mix up.

**The set of mark names is closed.** An unknown name is refused rather than silently creating a file — if a typo
becomes "a mark nobody reads", it stays invisible until someone asks why a phase has no data. Adding a phase
takes three steps, and any one alone is not enough.

1. Add it to the name set in `marks.sh` (`--names` prints the names that can be written). **Adding it is what makes it
   writable**
2. Put it in the order in the reading side's `scripts/closed-loop/phases.ts`. Intervals are formed between adjacent marks **that actually
   exist**, and a missing mark is not filled in by guessing — "if it was not marked, it does not exist"
3. Place the mark on the side that crosses that phase (hook / git hook / skill)

**What opens and closes a window is the hook payload.** What ends one is a human saying "that is done" —
when `SessionStart`'s `source` reports an explicit discard of context, or when `PreCompact`'s `trigger` reports a manual
compaction. `SessionStart` reports automatic and manual compaction without distinguishing them, so a `SessionStart`
compaction is not treated as a boundary, and the manual side is caught with `PreCompact`. `SessionEnd` closes the current window. An unknown
hook or an unreadable payload does not rotate it (the direction of degradation is the common convention above).

**A mark that arrives at a closed window opens the next window.** A commit that lands after a session ended is not a late footnote to
what ended but the start of something, and binding it into the closed window would put marks after
the window's own end, making intervals impossible to compute. Only the two terminal marks are the opposite: a "close" on a closed window is the same fact a second time,
and an "open" marks by the act of opening itself. **"Look-only" paths (listing, diagnostics) do not create windows** — otherwise empty windows
nobody marked would remain in the reports forever.

**To track an improvement**, create one GitHub label such as `improvement/cache-fix` for that improvement.
Use lowercase ASCII letters and digits, with single hyphens between words. Apply the label to the classified
Feedback Issue you close as completed when the improvement lands, and to each finding you identify as the same problem.
Keep at least one recognized `feedback/<kind>` label. The weekly ranking groups by those categories.
Changing them preserves the match as long as one recognized category remains.

The weekly report uses the latest completion for that key by the period end. It counts windows that closed
after that completion through the period end, even if posted later. It lists unclassified findings and missing,
invalid or multiple improvement labels separately by issue number. This includes older issues. Add a key only
after verifying the match. Reruns use current labels and never infer a key from the text.

**Re-measurement is run by a weekly Actions workflow** (`.github/workflows/closed-loop-weekly.yaml`). [0080](../docs/adr/0080-agent-environment-loop.md) treats observation through re-measurement as one cycle and re-measurement as a phase that cannot be skipped, and **a phase that relies on a human remembering is a phase that gets skipped**. Only the observations written in the issue are read, and the records never leave the local machine (the same ADR's decision to limit reading records to this repository's share). Only folding is triggered explicitly by a human from a terminal — when an unintended fold happens, an unattended run has nobody to notice it.

Claude Code and Codex keep a separate window pointer for each session in the worktree. Their hooks
attach the session ID and local transcript path to the window. The sender reads the bound transcript
and checks the session, worktree, and time range before counting events or selecting Claude Code
review excerpts. For Codex it also looks for the same file name in the archive, and then for the `.zst` file Codex compresses an old
transcript into. A window with an unavailable or unverified source reports its transcript observations
as unmeasured. Only counts and phase timestamps are sent for Codex. GitHub receives no transcript
content, local paths, or session IDs. Codex tool failures are omitted when result status is unavailable.

Codex skills prefix each direct mark and `git commit` with `CLOSED_LOOP_CODEX=1` so the caller is known even if the session ID is lost.
Git passes that flag to post-commit. A direct call can also identify Codex by the presence of `CODEX_THREAD_ID` or `CODEX_SESSION_ID`,
or a nonempty `CODEX_TOOL_CALL_ID`. Explicit Codex marking takes precedence, followed by a Claude session ID and then implicit Codex signals. With no caller information,
Git keeps the shared window for human commits. A tool call ID cannot identify a session.

The nonempty session IDs must agree. Hooks use the payload's `session_id`. Before writing, both paths read the session's own pointer
under the same lock as rotation, and for Codex they also check that the window records that session. `--list`, and `--window` when a window already exists, do the same without the lock. If a direct Codex mark lacks a usable ID or encounters a broken pointer, or any direct mark
times out on the lock, loses it before the mark is written or fails to write, it writes no mark, says so on stderr and appends a local diagnostic to `tmp/closed-loop/unattributed.log`. Neither `--list` nor `--window` falls back
to the shared window when attribution fails.

Findings are **not kept in the repository; the issue tracker holds them** ([0080](../docs/adr/0080-agent-environment-loop.md)'s decision not to keep the authority for findings in the repository). When the
operator has set `closedLoop.autoSend` to `true` in the clone's local Git configuration, `send.sh` hands over, at session
start, the windows that are closed but not yet delivered — communicating from a session that is about to end would hang somewhere nobody
is watching. A context discard closes the window and triggers `SessionStart` at the same time, so in practice
it is sent almost immediately at every boundary. Sending runs detached in the background, and the absence of `pnpm` and an authenticated `gh` is
not a failure: the window is carried over to the next time, unsent. Sending takes a lock shared by all worktrees alongside the sent index;
`--dry-run` does not touch the index, so it may be looked at even while sending. The destination is derived from the `.git` remote, and no setting
holds a destination.
Automatic delivery is on by default only in a clone whose `origin` is the template's own repository. <!-- boilerplate-only:line -->

For a Claude Code window, `send.sh` passes selected excerpts of human messages to the local Claude CLI and publishes its
findings, classification labels and the calls to skills this repository declares. It selects messages that show friction first,
then fills the limit with ordinary messages, those around a skill call first. Excerpts stay out of the issue: a section that repeats one, or
looks like a secret, is dropped. `--no-summary` sends the counts alone.

## `doc-router/`

Names **the documents that govern the path about to be edited**, at the moment of writing. The routing table is
held by [`doc-router/routes.conf`](doc-router/routes.conf), and the `PreToolUse` hook returns only the matching lines.
The format and the constraints on adding lines are stated at the top of `routes.conf`.

**Being incomplete is not a defect.** For a path with no entry it prints nothing, and you trace from the index as usual
(`--hook` adds nothing for an unmatched path; only when called directly with arguments does it print one diagnostic line
saying nothing matched). Only **a wrong entry** is a defect — if it points at a nonexistent document, the reader reads the one
document named and concludes "that was enough". The existence of the targets, the shape of the lines, and duplicate globs are
checked by `scripts/doc-router.gate.test.ts`.

**The nearest README is not listed.** Putting in the table what can be derived by walking upward makes the table and the tree both
answer the same question, and only one of them goes stale. Only destinations that walking does not reach are listed.

A glob is matched as a shell `case` pattern against the repository-root-relative path. **`*` crosses separators**,
so `src/app/*/layout.tsx` matches at any nesting depth, and `*.test.ts` matches anywhere.
When several lines match one path, all of them are returned.

The envelope of the returned text follows the common convention above — the routing-table values are made to declare themselves data, and the single sentence that acts as an instruction
is placed after them in the tool's own words.

## Related ADRs

The decisions the mechanisms here follow. **Shell comments do not point at ADRs directly; they trace this section**
([docs/rules.md](../docs/rules.md#comments)).

- [0078](../docs/adr/0078-script-structure.md) — the exception that keeps what is called from hooks in shell, and putting the main body in `scripts/`
- [0080](../docs/adr/0080-agent-environment-loop.md) — what is measured for / where marks live / how far records may be read
- [0081](../docs/adr/0081-development-window-as-feedback-unit.md) — that the unit is the window, and that marks come first and records are a supplement

## About Editing

`AGENTS.md`'s `AI Modification Scope` enumerates the paths agents may touch, and this directory is not in
that list. **Unless the user instructs it, or a procedure that targets this directory is running, do not create, change, or delete anything under `.agents/`.**
