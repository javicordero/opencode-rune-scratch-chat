# Findings

What was checked against the real product, one section per check, with the verdict, the method and
the evidence. `docs/ARCH.md` §2, §2b, §2c and §2d are the summary tables; this file is the long form.

## How to read the evidence

Three kinds of evidence appear below, and each section says which one it used:

- **[probe]** - a live request against the installed app's server, recorded in `docs/ARCH.md`. The
  result is cited as recorded; it was not re-run while writing this file, because re-running it means
  opening a user project and leaving rows behind.
- **[schema]** - read from the product's own SQLite databases on this machine, which hold the
  definitions they run with: server `~/.local/share/opencode/opencode.db` (tables `project`,
  `session`) and desktop `%APPDATA%\rune-opencode\opencode.sqlite` (tables `plugin`,
  `plugin_trust`).
- **[source]** - read from files that ship with the product: `types/opencode.d.ts` (the contract
  declarations, 2026-12-08 build, contract 1.19) and the ARCH §2b citations into the app source.

Re-verified on 2026-12-08 against the installed build unless a section says otherwise.

---

## 1. Subfolders of one root share one project

**Verdict:** confirmed. This is the assumption the whole plugin rests on.

**Method.** Schema of the server database, plus the `POST /api/session` answer recorded in ARCH §2.

**Evidence.** `session` has `project_id TEXT NOT NULL` with
`CONSTRAINT fk_session_project_id_project_id_fk FOREIGN KEY (project_id) REFERENCES project(id) ON DELETE CASCADE`
and an index `session_project_idx` [schema]. `project` carries `worktree TEXT NOT NULL` (the folder the
project was resolved from), `vcs`, `name`, `sandboxes` [schema]. A project is resolved by walking
upward to the nearest `.git`/`.hg`; `POST /api/session` answers `{id, projectID, subpath,
location.directory}` [probe, ARCH §2]. The two agree: sessions in different subfolders carry the same
`project_id` and differ only in `directory`/subpath.

**Consequence used by the plugin.** One `git init` at the root groups every conversation folder, which
is what makes "Scratch Chats" a single project. A second repository inside a conversation folder would
break exactly this, so the plugin never creates one.

---

## 2. Per-conversation directory and subpath

**Verdict:** confirmed.

**Method.** Schema of `session`, plus the creation answer recorded in ARCH §2.

**Evidence.** `session.directory TEXT NOT NULL` [schema]: the directory is a column of the session row,
not something derived from the project. `POST /api/session` returns `location.directory` and `subpath`
together [probe]. `src/sdk.js:createSession` reads `location.directory` with `directory` as a fallback,
which is why the plugin trusts the answer over the request it sent.

**Consequence.** Each chat can have its own folder while sharing the project, and the session keeps
that folder across restarts because it is stored in the row.

---

## 3. `git init` inside a folder

**Verdict:** confirmed.

**Method.** The VCS endpoint exists in the server binary and returns 204; recorded in ARCH §2.

**Evidence.** `POST /api/vcs/init?location[directory]=...&provider=git` -> 204 [probe]; the string
`/api/vcs/init` and `Directory does not exist` are present in `opencode-cli.exe` [source]. The plugin
also runs the `git` binary directly for the root (`src/fs.js:gitInit`, `git init` with `cwd`), because
the root lives outside the active workspace and the workspace file APIs are confined to it.

**Consequence.** Two code paths create repositories: the server's VCS endpoint for a new project, and
the `git` binary for the root. Both are verified above; a missing `git` on `PATH` is reported as
`git.missing` instead of throwing.

---

## 4. The project rename persists

**Verdict:** confirmed. Renaming survives a restart.

**Method.** Schema of `project`, the PATCH contract, and the fact that the name is a database column
rather than a cache entry.

**Evidence.** The server's own definition, read from the database [schema]:

```sql
CREATE TABLE `project` (
  `id` text PRIMARY KEY,
  `worktree` text NOT NULL,
  `vcs` text,
  `name` text,
  ...
)
```

`PATCH /api/project/{id}` accepts `{name?, canonical?, icon?, commands?}` and answers 200 with
`Project.Info` [probe; `src/sdk.js:patchProject`]. There is no DELETE for a project [probe, ARCH §2],
so the row and its name are permanent for the life of the database.

**Consequence.** `src/group.js` renames the root's project to `Scratch Chats` once and then records the
id in the plugin's bookkeeping, so a later user rename is not fought. A failed PATCH does not record
the id, so the next reload retries.

---

## 5. `AGENTS.md` and config resolution walk upward (the assumption this plugin refutes)

**Verdict:** the original assumption was **wrong**, and the design changed because of it.

**Method.** Source read of the app's config and file-access modules, recorded in ARCH §2b (C4).

**Evidence.** `config/plugin/instruction.ts:42-48` walks ancestors up to the git root, or to `$HOME`
when the chat sits under the home directory - and `%LOCALAPPDATA%` is under the profile, so the walk
goes above the root. `config/discovery.ts:97-102` walks to the filesystem root looking for
`opencode.json`. `file-access.ts:262-268` treats anything inside the worktree as internal, so
`write`/`edit` with `..` never asks and the default agent is allow-all. The file index does respect
the session's cwd, which is why search results look private when they are not.

**What this refutes.** "A folder per conversation isolates the conversation". It isolates the working
directory for tools that resolve relative paths from it. It does not isolate instructions: a root
`AGENTS.md` would reach every chat, and so would one at the profile level.

**Consequence.** The plugin writes nothing at the root except `.git` (`src/workspaces.js:ensureRoot`
only creates the folder and the repository), and the README states the limit instead of implying a
guarantee. [LIMITATIONS.md](LIMITATIONS.md) items 1 and 2 are this finding in user terms.

---

## 6. The native `+` opens in the root

**Verdict:** confirmed.

**Method.** The host's own new-session action, plus the shape of a session row created at the root.

**Evidence.** A session created without an explicit folder takes the project's worktree as its
`directory`, so for the root project it lands in the root itself and its `subpath` is empty [schema:
`session.directory`, `project.worktree`; ARCH §2]. The design already accounts for it: `Adopt` exists
(`src/workspaces.js:adopt` - `mkdirs`, `moveSession`, then a `getSession` confirmation) precisely
because a session can be born at the root, and `workspaces.list` marks those rows with `atRoot`. The
plugin cannot rebind the host's button.

**Consequence.** The section marks root-born sessions and offers Adopt on them. Documentation tells the
user to prefer the plugin's own `+` so this does not happen.

---

## 7. `move` semantics

**Verdict:** confirmed, including the failure mode.

**Method.** Recorded probe plus the strings in the server binary.

**Evidence.** `POST /api/session/{id}/move` -> 204, keeps the id and the whole history, appends a
synthetic `location-switched` message, and rejects a missing directory with 400
`InvalidRequestError` "Directory does not exist: <dir>" [probe]. Both `location-switched` and
`Directory does not exist` are present in `opencode-cli.exe` [source]. The plugin sends
`{location: {directory}}` (`src/sdk.js:moveSession`) and maps that 400 to `move.directoryMissing`;
404 becomes `session.notFound`.

**Consequence.** Conversion and Adopt create the destination before moving once, and never move
speculatively: each move appends a message to the conversation, so a retry loop would be visible to
the user as chat noise.

---

## 8. Subagents and busy sessions

**Verdict:** partially verified. The schema confirms the shape; the runtime behaviour of a busy parent
was not re-run in this session.

**Method.** Schema of `session`; the plugin's own guards.

**Evidence.** `session.parent_id TEXT` with index `session_parent_idx` [schema]: a subagent is an
ordinary session row with a parent, so `Sessions.List()` returns subagent rows as well as top-level
ones. `session.permission TEXT` exists too [schema], which is where a per-session permission override
would live if the plugin used one. The plugin refuses to act on a busy session: `session.busy` is
checked before `remove` (`src/workspaces.js`) and before `convert.plan` (`src/convert.js`), returning
`session.busy` instead of fighting a running turn.

**Open question.** Whether a child session inherits the parent's directory is not verified here. The
section lists every session whose `directory` is inside the root, so a subagent that shares the
folder will appear as a row of its own until it is filtered; this is a cosmetic defect, not a
correctness one, and is left as a known issue rather than guessed at.

---

## 9. The `since` table and the contract floor

**Verdict:** confirmed. The floor is 1.15, and the build under test is newer than the floor.

**Method.** Read of `types/opencode.d.ts` (the declarations of the installed build) and of the
declaration doc blocks for the symbols the plugin actually uses.

**Evidence.** The shipped declarations contain 320 members tagged `@since 1.15`, 246 at 1.14, 37 at
1.19, 6 at 1.16, 1 at 1.17, 1 at 1.18 and older ones down to 1.5 [source]: the app is a 1.19-era build,
so anything the plugin uses must be checked against 1.15 rather than against what the installed app
happens to offer. The symbols the plugin needs:

| Symbol | `@since` | Where |
|---|---|---|
| `Sessions.List(options?)` | 1.14 | `types/opencode.d.ts:9785` |
| `Workspace.PickDirectoryAsync` | 1.14 | `types/opencode.d.ts:10299` |
| `Dialog.ConfirmAsync` | 1.14 | `types/opencode.d.ts:9969` |
| `Tabs.Open(spec)` | 1.14 | `types/opencode.d.ts:9998` |
| `ui.settingsRow`, `ui.settingsList`, `ui.keybind`, `ui.listbox`, `ui.option`, `ui.button`, `ui.field`, `ui.switch` | none or 1.12 | `types/opencode.d.ts:11444-11493` |
| `Layout.OpenDraft`, `System.Reveal`, `Popover.Open`, `Toast.Info`/`Error`, `Commands.Keybind` | none | `types/opencode.d.ts:10077, 10230, 9943, 9933, 10117` |

`App.PluginDataDir` (1.15, `types/opencode.d.ts:10190`) exists but is unused: the plugin resolves
`%LOCALAPPDATA%` itself. The slots set the floor: `sidebar.header`, which the plugin needs for its
one-click button, is 1.15 (ARCH §6 item 8), which is why `plugin.toml` declares `contract = "1.15"` and
not lower.

**Caveat.** The table above is a manual audit. `test/contract.test.js` checks that every service name
and every `ui.*` node exists in the declarations; it does not check `@since`, so a future edit could
introduce a 1.19 symbol without failing a test.

---

## 10. The folder lock and the unload workaround

**Verdict:** confirmed, including that the workaround is best effort.

**Method.** Source read of the location service (ARCH §2b, V6) and the strings in the server binary.

**Evidence.** A location that ran a shell command holds a file lock for the life of the server
(`location-services.ts:172`, `idleTimeToLive: infinity`) [source]. `DELETE /api/debug/location` is
idempotent - 204 even for a path that was never loaded - never validates the path, and shuts down the
permissions and forms pending in that location [probe]. `/api/debug/location` and `idleTimeToLive`
are present in `opencode-cli.exe` [source].

**Consequence in code.** `workspaces.remove` deletes the session, calls `sdk.unloadLocation` as best
effort (404 and 405 count as success, `src/sdk.js:unloadLocation`), then `removeTree`; a sharing
violation from `rd` maps to `delete.locked`, the folder stays, and the path goes into
`state.pendingDeletes` [source]. Nothing retries it: the plugin does not poll, and the list is
bookkeeping that a later delete of the same folder clears. Without a shell run there is no lock at all,
which is why most deletes simply work.

---

## 11. The draft lifecycle

**Verdict:** confirmed, with one user-visible consequence worth stating.

**Method.** The `OpenDraft` contract and the storage of drafts.

**Evidence.** `Layout.OpenDraft(spec)` opens "a new session's draft in a folder on a listed server,
with a prompt typed in" (`types/opencode.d.ts:10077`), and `DraftSpec` is described as "a new session's
draft, opened with `Layout.OpenDraft`" (`types/opencode.d.ts:6561`). The desktop database keeps draft
state of its own (`draft_rev (key, rev)`, `outbox`, `session_preview`) [schema], separate from the
server's `session` table, and `OpenDraft` hands the host a draft, not a session [source].

**Consequence in code.** `newScratchChat` creates the folder, calls `OpenDraft` and returns
`{directory, sessionId: null}`; no session and no dialog. Because the sidebar section is built from
`Sessions.List()` (`src/workspaces.js:list`), a folder whose draft was never sent does not appear in
the section - it exists on disk, and the tab holds it until it is sent or closed. This is intentional
(the plugin has no database of its own) but it is the one place where "the folder exists" and "the
section lists it" disagree.

---

## 12. Sidebar grouping and slot limits

**Verdict:** confirmed by source (ARCH §2b, V8/V9).

**Method.** Source read of the sidebar and slot host.

**Evidence.** The sidebar groups by whatever the user picked (`GroupBy`: none by default, then
status/project/server), so a single project only looks like one group when the user chooses *Project*;
each row shows as `basename(directory)` under its project (`source.rs:276-280`) [source].
`sidebar.section` receives no height and no scrolling, so the plugin sets `h`/`maxH` and drives
`scrollY` itself, inside about 226 pt of usable width [source]. `sidebar.header` has room for one or
two small icon buttons and also renders on a collapsed sidebar, where it is offscreen and inert
[source]. `home.main` draws only on the Home route, at most 720 pt wide [source]. The native list
cannot be hidden or replaced: a section adds to it [source].

**Consequence in code.** One `small` icon button in the header, one section with a 24 pt head and 26 pt
rows, and no assumption that the section gets a height. The Home card is a single row-wrapping card
that degrades below 720 pt.

---

## 13. The headless validation harness

**Verdict:** confirmed to exist; not run against this plugin while writing this file.

**Method.** The flags are present in the installed binary and documented in ARCH §2d.

**Evidence.** `--plugin-dir`, `--plugin-index`, `--snap`, `--tree`, `--script` and `--plugin-hot` all
appear in `opencode-desktop.dll` [source]. `--snap` runs headless: it skips the single-instance check,
onboarding, the sidecar and every write, exits 0, produces a deterministic PNG, and prints
`plugin index:` lines on stderr listing plugins (state and origin), commands, slots, panels, popovers
and settings pages [probe, ARCH §2d]. Dialogs are not listed; they need `--tree`/`--script` or a
windowed look. A windowed `RUNE_DIRS_ROOT` run must never be used: a release build starts no sidecar, so
it talks to the user's own server and writes about 1 GB [probe].

**Why it was not run here.** It starts the app against a scratch data root, and the plugin was still
being assembled while this file was written. The harness is recorded as available, not as passed; the
`plugin index:` output for this build is the check to run before a release.

---

## Known limitations

The user-facing list, with what you can do about each, is [LIMITATIONS.md](LIMITATIONS.md). In short:

1. No sandbox: one worktree, tools reach the whole repository (and, with the default agent, outside it).
2. Root-level `AGENTS.md`/`opencode.json` reach every chat; so do profile-level ones.
3. The native `+` opens in the root, not in a subfolder.
4. Delete is best effort; a locked folder is freed after the server restarts.
5. A conversion keeps the source, and a stored `cd` can leave the agent on the old path for one message.
6. No "confine to chat" setting, because a partial one would be a promise the host cannot keep.
7. Windows only, in practice.
8. Grouping is the host's setting; the plugin's project only reads as one group under *Project*.
9. Unverified here: child sessions of a subagent may appear as rows of their own in the section.
10. Unverified here: the per-session permission override (`session.permission`) is stored but the plugin
    does not use it, so no code path depends on it.
