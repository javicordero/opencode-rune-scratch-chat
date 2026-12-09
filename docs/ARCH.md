# Scratch Chat — architecture and module contracts

Status: implementation contract. Authoritative for module boundaries; change it only with the
orchestrator. Everything below is derived from the OpenCode Rune contract 1.19 declarations and from
live API probing against the installed app (see `docs/FINDINGS.md`).

## 1. What this plugin is

A native OpenCode Rune plugin (CommonJS/Psychoscript, no build step) that turns "start a scratch
conversation" into one click:

1. It keeps **one** folder, the *workspace root*, containing **one** `.git` (or `.hg`) so every
   conversation folder underneath resolves to the same server project, which the plugin renames to
   **Scratch Chats**.
2. Each conversation gets its **own** subfolder of that root, so the agent's working directory is
   private to that conversation.
3. It can promote a conversation into a real project folder of its own (*Convert to Project*), and
   it can start a real project anywhere (*Start New Project*).

Non-goals: no second sidebar, no HTML/CSS, no fork of the host, no global config changes, no
background polling, no own database.

## 2. Verified host facts that shape the design

| Fact | Consequence |
|---|---|
| The server resolves a project from the nearest `.git`/`.hg` upward; otherwise the folder is its own project. | One `git init` at the root groups every conversation under one project. |
| `POST /api/session` returns `{id, projectID, subpath, location.directory, ...}` and resolves the project **fresh**. | Trust the created session's `projectID`; do not ask `GET /api/location` to decide grouping. |
| `GET /api/location` serves **cached** "loaded locations" and is sticky after a `git init`. | Never use it as ground truth; never call `POST /api/location/reload` (it tears down running sessions). |
| `POST /api/session/{id}/move {directory}` → 204, keeps the id and history, appends a synthetic `location-switched` message, rejects a missing directory with 400. | Conversion must create the destination first, move once, and never spam moves. |
| `POST /api/session` accepts a **nonexistent** directory (200, phantom project row). | Always `mkdir` before creating a session; never rely on the server to validate. |
| Loaded folders stay **locked on disk** until the location is unloaded; deleting the session is not enough. | Deleting a conversation folder is best effort: delete session → best-effort `DELETE /api/debug/location` → remove folder, and report `locked` honestly. |
| `/api/project` rows are permanent (no DELETE; only PATCH). | Never create throwaway root folders: one root, forever. |
| Workspace file APIs are confined to the **active workspace**; our root lives outside it. | All filesystem work goes through `Process.RunAsync` (git, robocopy, cmd). |
| `App.PluginDataDir()` = `<data>/plugin-data/<id>`; no home/AppData accessor exists. | Read `%LOCALAPPDATA%` once through `cmd /c echo %LOCALAPPDATA%` and cache it. |
| Sessions in subfolders of a root with `.git` share `projectID` and differ in `subpath`. | The sidebar section can group by `projectID` / by path prefix. |

## 3. Data layout

```text
%LOCALAPPDATA%\Scratch Chat\            <- the workspace root (settings.root)
  .git\                                 <- created once, no commits, no remote
  2026-12-08-my-chat\                   <- one conversation
  2026-12-08-chat-2\
  2026-12-09-another\                   <- one workspace per conversation
```

Rules:
- **Nothing but `.git`** is written at the root: no `AGENTS.md`, no `.gitignore`, no marker files.
  A root `AGENTS.md`/config would be inherited by every conversation (the server walks upward), so
  the plugin must never create one. Document this for users.
- Folder name: `<YYYY-MM-DD>-<slug>`, slug from the draft's prompt text or `chat`, suffixed
  `-2`, `-3`… on collision. Date is local time.
- The root itself is never a conversation directory once *Adopt* exists.

## 4. Modules

All modules are CommonJS. `require` paths are relative and may cross into `src/`.
Services are **injected**; modules never call `ctx.GetService` themselves except `init.js`.

```text
plugin.toml        manifest (hub)
init.js            wiring only: services -> modules -> commands/ui (hub)
src/paths.js       pure helpers, no host APIs (unit-tested)
src/section.js     sidebar block: placement, root filter, order, title (unit-tested)
src/fs.js          filesystem through Process.RunAsync
src/sdk.js         HTTP API wrappers through Server.RequestAsync
src/state.js       settings + bookkeeping in Store.Value
src/workspaces.js  scratch chat lifecycle
src/projects.js    Start New Project
src/convert.js     Convert to Project
src/commands.js    command registrations
src/ui.js          slots, dialogs, settings page
locales/en.json    messages
locales/es.json
```

### 4.1 Result type

Every fallible operation returns, never throws:

```js
{ ok: true, value: T }        // or { ok: true, value: undefined }
{ ok: false, code, detail }   // code is a stable identifier; detail is untranslated debug text
```

Error codes (UI translates; modules never build user-facing sentences):
`name.empty | name.tooLong | name.illegalChars | name.reservedWord | name.trailingDotSpace |
name.exists | path.empty | path.notAbsolute | path.exists | path.notWritable | path.illegal |
root.unavailable | git.missing | git.failed | session.notFound | session.busy |
session.duplicate | copy.failed | copy.partial | move.failed | move.directoryMissing |
delete.locked | delete.failed | adopted.nothing | convert.sameFolder | http.error | network.error |

### 4.2 `src/paths.js` — pure

```js
slugify(text)                          // -> "my-chat"; lowercase a-z0-9, single dashes, <=40, no lead/trail dash
workspaceName(dateMs, title, taken)    // -> "2026-12-08-my-chat" (+ "-2"… on collision); taken: string[]
isInsideRoot(root, path)               // -> boolean; true for a strict descendant of root (case-insensitive)
samePath(a, b)                         // -> boolean; slash/case-insensitive comparison
joinPath(dir, name)                    // -> "dir\name" (backslash on win32, forward elsewhere)
validateName(name)                     // -> {ok:true,value:name} | {ok:false,code}
validateDirectory(path)                // -> {ok:true,value:path} | {ok:false,code:path.notAbsolute}
RESERVED_WORDS                         // CON PRN AUX NUL COM1-9 LPT1-9 (case-insensitive, with or without extension)
```

`validateName` rejects: empty/whitespace; > 64 chars; any of `<>:"/\\|?*` or control chars;
`%` (cmd expansion); trailing space or dot; a reserved device name (also as `NUL.txt`).

### 4.3 `src/fs.js` — Process only

```js
createFs(Process) -> {
  localAppData():     Promise<string | null>     // cached; cmd /c echo %LOCALAPPDATA%
  exists(path):       Promise<boolean>
  isDirectory(path):  Promise<boolean>
  mkdirs(path):       Promise<Result>
  removeTree(path):   Promise<Result>            // cmd /c rd /s /q "<path>"; code "delete.locked" on sharing violation
  copyTree(src, dst): Promise<Result>            // robocopy /E /COPY:DAT /R:2 /W:1 /NFL /NDL /NJH /NJS; 0-7 ok, >=8 "copy.failed"
  gitInit(dir):       Promise<Result>            // git init; "git.missing" when the program cannot start
  isGitRepo(dir):     Promise<boolean>           // git -C <dir> rev-parse --git-dir
}
```

`localAppData` also accepts `USERPROFILE` for non-Windows platforms (use `$HOME`); the plugin is
Windows-first but must not crash elsewhere.

### 4.4 `src/sdk.js`

```js
createSdk(Server) -> {
  location(directory):            Result<{directory, project:{id, canonical, directory}}>
  createSession({directory,title}): Result<{id, projectID, subpath, directory, title}>
  getSession(id):                 Result<session>
  messages(id):                   Result<array>
  moveSession(id, directory):     Result<null>     // maps 400 "Directory does not exist" to "move.directoryMissing"
  deleteSession(id):              Result<null>
  patchProject(id, patch):        Result<project>
  initVcs(directory, provider):   Result<null>
  listProjects():                 Result<array>
  unloadLocation(directory):      Result<null>     // DELETE /api/debug/location; absent → {ok:true} (best effort)
}
```

All paths pass through `Server.EncodeUri` for query strings; `Server.RequestAsync` handles auth.
Non-2xx → `{ok:false, code:"http.error", detail: response.text}`; no response → `"network.error"`.

### 4.5 `src/state.js`

```js
createState({ Store }) -> {
  settings(): { root, showActions, location }
  updateSettings(patch): void
  Changed: Signal                                // ctx signal; call Changed.Fire() after a write
  renamedProjectIds(): string[]                  // projects already renamed to "Scratch Chats"
  markRenamed(projectId): void
  pendingDeletes(): string[]
  addPendingDelete(dir): void
  clearPendingDelete(dir): void
}
```

Store names: `settings` (global) and `bookkeeping` (global), declared in `plugin.toml`.
`root` default is resolved lazily (`fs.localAppData() + "\\Scratch Chat"`) and stored on first use.
The server is the source of truth for sessions/projects; the store holds preferences and retry
bookkeeping only.

### 4.6 `src/workspaces.js`

```js
createWorkspaces({ sdk, fs, state, Layout, Sessions, now }) -> {
  ensureRoot():                 Promise<Result<{root, created:boolean, git:boolean}>>
  newScratchChat({title,prompt}): Promise<Result<{directory, sessionId:null}>>
  adopt(session):               Promise<Result<{directory}>>
  remove(sessionId, directory): Promise<Result<null>>
  open(directory, prompt?):     void             // Layout.OpenDraft({directory, prompt})
  list():                       Array<{session, directory, inside:boolean}>
}
```

- `ensureRoot` → resolve root (settings or default), `mkdirs`, `isGitRepo` → `gitInit` if missing;
  verify with `isGitRepo` again. Never touches anything else in the root.
- `newScratchChat` → `ensureRoot`, pick the folder name (`paths.workspaceName` over the folders in
  the root it can see — use `exists` per candidate), `mkdirs`, then `Layout.OpenDraft`. No session is
  created and no dialog is shown.
- `adopt` → a session whose `directory` is the root itself (`subpath` empty) moves into a fresh
  subfolder: `mkdirs`, `sdk.moveSession`, verify `getSession` reports the new directory.
- `remove` → refuse when `session.busy`; `deleteSession`, best-effort `unloadLocation`, `removeTree`;
  on `delete.locked` keep the folder and record it in `pendingDeletes`. Never delete outside the root.

### 4.7 `src/projects.js`

```js
createProjects({ sdk, fs, state, Layout }) -> {
  defaultLocation():                   Promise<string>   // settings.location || <localAppData>\Scratch Chat Projects
  checkTarget({name, location, git}):  Promise<Result<{directory, exists:boolean}>>
  create({name, location, git}):       Promise<Result<{directory}>>
}
```

`create` → validate name → `mkdirs` (single level; the parent must exist) → optional `sdk.initVcs` →
`Layout.OpenDraft`. Roll back the created folder when `initVcs` fails and the folder was new.

### 4.8 `src/convert.js`

```js
createConvert({ sdk, fs, state, Sessions }) -> {
  plan(sessionId, {name, location}): Promise<Result<{from, to, session}>>
  run(plan):                         Promise<Result<{directory}>>
}
```

`plan` validates: session exists, not `busy`, `from` is inside the root, `to` is not inside
`from`, `to` does not exist. `run`: `copyTree` → verify `to` exists and is non-empty → `gitInit` →
`moveSession` → `getSession` confirmation. On a failed move: keep the copy and return
`{ok:false, code:"move.failed", detail:<copy path>}` so the user keeps their files; never delete the
source.

### 4.9 `src/commands.js`

```js
register(ctx, deps) -> void
```

| id | title key | bind | enabled |
|---|---|---|---|
| `new` | `command.new.title` | `ctrl+alt+n` | always |
| `project` | `command.project.title` | — | always |
| `convert` | `command.convert.title` | — | routed session inside a scratch root and not busy |
| `settings` | `command.settings.title` | — | always |

Ids are namespaced by the host as `scratch-chat.<id>`. `commands.js` calls into `workspaces`,
`projects`, `convert` and `ui`; it owns no logic of its own.

### 4.10 `src/ui.js`

```js
createUi(ctx, deps) -> {
  refresh(): void
  openStartProject(): void
  openConvert(sessionId, from): void
}
```

Surfaces:
- `home.main`: a card with the title, the root path in `text-weak`, and two buttons
  (`New scratch session`, `New project`).
- Copy: clear titles and no subtitle that restates them; the fields and the primary button say what
  happens, errors and validation say what is wrong, and `draft` never appears in the UI (it is the
  host's word, kept only in this document and in `FINDINGS.md`).
- `sidebar.section`: a `Scratch Chats` header (the host's section-header type: 11.5/520,
  lh 16, tracking 0.12, `text-faint`, in a 26pt row at px 8), two native-looking rows — `New scratch
  session` with `prompt` → `newScratchChat`, and `New project` with `grid-plus` → the start-project
  dialog — then the root's conversations (from `Sessions.List`, newest `updated` first) in a list
  capped at 240pt with `scrollY`; a row opens its tab and closing the tab leaves the row. The block's
  slot is decided by `PLACEMENT` in `src/section.js` alone. Rows come from cached state;
  `Sessions.Changed` triggers `refresh`.
- Settings page `settings` (`AddSettingsPage`): root path + Reveal + Change, `showActions` switch, shortcut read-only row.
- Dialogs `start-project` and `convert`: `ui.dialogHeader`, labeled `ui.field` (with
  `ctx.CreateEditor`), folder row with a `PickDirectoryAsync` button, the final
  path previewed in `text-weak`, a primary button and a cancel button. Errors render as
  `status-danger` text with the translated code.

All copy comes from `I18n.T`; the module owns `locales/en.json` and `locales/es.json` and must keep
them in sync (same keys, same order).

### 4.11 \`src/group.js\`

\`\`\`js
createGroup({ sdk, state, workspaces }) -> { ensureNamed(): Promise<Result<{projectId, canonical, renamed}>> }
GROUP_NAME = "Scratch Chats"
\`\`\`

Renames the root's project once. Never renames a project whose id is already in
\`state.renamedProjectIds()\` (the user may have renamed it on purpose afterwards), returns
\`root.unavailable\` while no session has created the project row yet, and marks the id only after a
successful \`PATCH\`.

## 5. i18n key namespace

`command.*`, `sidebar.*`, `home.*`, `dialog.project.*`, `dialog.convert.*`,
`settings.*`, `errors.<code>`, `common.*`. Every error code in §4.1 needs an `errors.<code>` entry in
both locales.

## 6. Invariants

1. **Path safety.** Any destructive operation (`removeTree`, `move`) requires
   `paths.isInsideRoot(root, path)` and `!samePath(root, path)`. No exceptions, no "trusted caller".
2. **No root litter.** The plugin writes only `.git` and conversation folders under the root.
3. **One move per conversion.** `move` appends a history message; never call it speculatively.
4. **mkdir before create.** Never let the server invent a project row for a missing folder.
5. **No polling.** Use `Sessions.Changed`, `Store.Value.Changed` and `ctx.CreateSignal` only.
6. **No blocking.** Every `…Async` is awaited inside `task.spawn` or an async handler; renders stay
   synchronous and read cached values.
7. **Fail soft.** A missing git, a locked folder or a 400 never throws into the host; it becomes a
   `Result` the UI shows.
8. **Never move a busy session.** `move` queues a busy session until the next step boundary and the running step keeps its old `cwd`; `convert` therefore refuses `session.busy`. A stored `cd` also survives a move — say so in the conversion confirmation instead of pretending the switch is total.
9. **Contract floor.** `contract = "1.15"` in `plugin.toml`; nothing used may have a higher
   `@since`. (`home.main` 1.14, `sidebar.section` 1.14, `sidebar.header` 1.15, `PluginDataDir` 1.15,
   `Sessions.List` 1.14, `PickDirectoryAsync` 1.14.)

## 7. File ownership

| File | Owner |
|---|---|
| `plugin.toml`, `init.js`, `tsconfig.json`, `types/*` | orchestrator |
| `src/paths.js`, `src/fs.js`, `src/state.js`, `src/workspaces.js` | worker core |
| `src/sdk.js` | worker core |
| `src/projects.js`, `src/convert.js` | worker flows |
| `src/commands.js`, `src/ui.js`, `locales/*` | worker ui |
| `test/*`, `docs/*`, `README.md`, `scripts/*` | worker docs |

## 2b. Live findings register (evidence)

Kept current as checks land; `docs/FINDINGS.md` is the long form.

| # | Finding | Status |
|---|---|---|
| C4 | **The shared git root is the whole trust boundary, and nothing enforces it.** `config/plugin/instruction.ts:42-48` walks ancestors up to the git root (or `$HOME` when the chat sits under home, as `%LOCALAPPDATA%` does) — so a root `AGENTS.md` would reach every chat. `config/discovery.ts:97-102` walks to the filesystem root for `opencode.json`. `file-access.ts:262-268` treats anything inside the worktree as internal, so `write`/`edit` with `..` never asks, and the default agent is allow-all. The file index does respect the session cwd. | Must mitigate |
| V6 | Deleting a conversation folder needs `DELETE /api/debug/location?location[directory]=<exact>` first: a location that ran a shell command holds a file lock for the life of the server (`location-services.ts:172`, `idleTimeToLive: infinity`). The call is idempotent (204 even for unloaded paths), never validates the path, and shuts down permissions/forms pending in that location — which for us is exactly one conversation. Without a shell run there is no lock at all. | Confirmed |
| C1 | Sessions in `R\\chat-a` and `R\\chat-b` share one `projectID` (`5f530ba2…`), differ in `subpath` (`chat-a`/`chat-b`); `GET /api/location` reports `project.canonical = R`. | Confirmed |
| C2 | `PATCH /api/project/{id}` writes `project.name` in the server's SQLite; `Project.list` re-reads it and `persist()` only touches `vcs`, so the name survives restarts. Shown as the sidebar's section heading. | Confirmed |
| C5 | `git init` inside a folder that is already its own project changes nothing (same canonical, same id); the parent's later `git init` only re-resolves on a fresh resolve. | Confirmed |
| C6 | The native new-session control of a project header opens the draft at `project.canonical` — the shared root — and the titlebar `+` defaults to the same. Root-born sessions are therefore the **default**, not an edge case. Detect with `session.directory === project.canonical`. | Confirmed |
| C7 | `move` → 204, same id, history kept, `projectID` recalculated, `subpath` dropped when the target is a project root; a missing directory is a 400 and leaves the session untouched. | Confirmed |
| C8 | `move` moves children recursively (best effort, failures only logged); a busy session is **not** rejected — the move is queued (`steer`/`queue`) until the next step boundary; a stored session `cwd` (`cd`) survives the move; `location-switched` is injected into the model context. | Partial |


Consequence for the design: "a private folder per conversation" is only true for tools that resolve relative paths from cwd. The plugin must either enforce the boundary itself (session `permissions` via `PATCH /api/session/{id}`) or state the limit plainly. A nested `.git` per conversation is **not** an option: it splits the group, which is the point of the plugin.

### 2c. UI constraints proven by source (V8, V9)

- The sidebar groups by **whatever the user picked** (`GroupBy`: none by default, then status/project/server). A single project only looks like one group when the user chooses *Project*. Each conversation row shows as `basename(directory)` under its project (`source.rs:276-280`).
- `sidebar.section` receives no height and no scrolling: the plugin must set `h`/`maxH` and drive `scrollY` itself (or `ui.virtualList`), inside ~226 pt of usable width.
- `sidebar.section` stacks full-width rows under the native actions, `gap` 8 between slots; each plugin section is
  wrapped in a `col` with a 10pt top margin (`sidebar.rs:363`), which the plugin's own `mt: -7` cancels.
- `home.main` draws only on the Home route, max 720 pt wide.
- `System.Reveal` accepts any absolute local path, outside the workspace included (`open_in.rs:479-484`), so "show folder" works.
- The native list cannot be hidden or replaced: the section adds to it.

### 2d. Validation harness (V9)

```powershell
$env:RUNE_DIRS_ROOT = "$env:TEMP\opencode\v9-$PID"
& "$env:LOCALAPPDATA\Programs\OpenCode Rune\opencode-desktop.exe" ``
  --plugin-dir "<plugin folder>" --plugin-index ``
  --snap "<root>\snap.png" 2>"<root>\plugin-index.txt"
```

Headless (`--snap`) skips single-instance, onboarding, the sidecar and every write: exit 0, a deterministic PNG, and `plugin index:` lines on stderr listing plugins (state, origin), commands, slots, panels, popovers and settings pages. **Dialogs are not listed** — prove them with `--tree`/`--script` or by opening them in a snap. Never launch a **windowed** `RUNE_DIRS_ROOT` run: a release build starts no sidecar, so it talks to the user's own server and writes ~1 GB.
