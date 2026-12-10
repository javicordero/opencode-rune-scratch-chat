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
| Loaded folders stay **locked on disk** until the location is unloaded; deleting the session is not enough. | The plugin offers no conversation deletion: it never removes an existing conversation folder, and a rollback only drops a folder this call created, before the session move. |
| `/api/project` rows are permanent (no DELETE; only PATCH). | Never create throwaway root folders: one root, forever. |
| Workspace file APIs are confined to the **active workspace**; our root lives outside it. | All filesystem work goes through `Process.RunAsync` (git, and `cmd.exe`/`robocopy` on Windows or `sh` on POSIX). |
| `App.Platform` is `"windows" | "macos" | "linux" | "web"` (`types/opencode.d.ts:10141`). | `init.js` reads it once and passes it to `paths.configurePlatform` and `createFs(Process, {platform})`; on the three desktop platforms nothing guesses the OS, and `web` keeps the defaults (no desktop process). |
| `App.PluginDataDir()` = `<data>/plugin-data/<id>`; no home/AppData accessor exists. | Read the per-OS data folder once through `Process` and cache it: `%LOCALAPPDATA%` on Windows, `~/Library/Application Support` on macOS, `${XDG_DATA_HOME:-~/.local/share}` on Linux (§4.3). |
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
- The root itself can host a conversation (the host's own new-session control opens there); Convert moves it out when it is promoted.
- The diagram is the Windows spelling; on macOS and Linux the default root is under the OS data folder (§4.3).

## 4. Modules

All modules are CommonJS. `require` paths are relative and may cross into `src/`.
Services are **injected**; modules never call `ctx.GetService` themselves except `init.js`.
`init.js` reads `App.Platform` (`types/opencode.d.ts:10141`) once and hands it to `paths.configurePlatform(platform)` and `createFs(Process, {platform})`.

```text
plugin.toml        manifest (hub)
init.js            wiring only: services -> modules -> commands/ui (hub)
src/paths.js       pure helpers, no host APIs (unit-tested)
src/actions.js     conversation predicates (unit-tested)
src/section.js     placement of the sidebar rows (unit-tested)
src/titlebar.js    visibility of the titlebar items (pure, unit-tested)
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
name.exists | target.exists | path.empty | path.notAbsolute | path.missing | path.notDirectory |
path.exists | path.notWritable | path.illegal |
root.unavailable | git.missing | git.failed | session.notFound | session.busy |
session.duplicate | copy.failed | copy.partial | move.failed | move.directoryMissing |
delete.locked | delete.failed | convert.sameFolder | http.error | network.error |

### 4.2 `src/paths.js` — pure

```js
createPathRules(platform)              // pure factory for "win32" | "darwin" | "linux": platform, separator, sameSegment, splitSegments, isInsideRoot, samePath, parentPath, joinPath, validateDirectory
configurePlatform(platform)            // rebinds the exported helpers to the host: "win32"/"windows", "darwin"/"macos"/"mac", "linux"; false (unchanged) for "web"/unknown
currentPlatform()                      // the platform the exported helpers use now
slugify(text)                          // -> "my-chat"; lowercase a-z0-9, single dashes, <=40, no lead/trail dash
workspaceName(dateMs, title, taken)    // -> "2026-12-08-my-chat" (+ "-2"… on collision); taken: string[]
isInsideRoot(root, path)               // -> boolean; true for a strict descendant of root (case follows the platform)
samePath(a, b)                         // -> boolean; separator-insensitive; case-insensitive on win32 only
joinPath(dir, name)                    // -> "dir\name" on win32, "dir/name" elsewhere; a Windows-shaped base keeps "\"
parentPath(path)                      // -> the containing folder, "" at a drive/share root, at "/" or for ""
validateName(name)                     // -> {ok:true,value:name} | {ok:false,code}
validateDirectory(path)                // -> {ok:true,value:path} | {ok:false,code:path.notAbsolute}; drive/UNC on win32, leading "/" on POSIX
RESERVED_WORDS                         // CON PRN AUX NUL COM1-9 LPT1-9 (case-insensitive, with or without extension)
```

`validateName` rejects: empty/whitespace; > 64 chars; any of `<>:"/\\|?*` or control chars;
`%` (cmd expansion); trailing space or dot; a reserved device name (also as `NUL.txt`).

Platform rules live in `createPathRules(platform)`, so the win32, darwin and linux cases all run on any machine (`test/paths.test.js`). `configurePlatform` rebinds the exported helpers and is what `init.js` calls with `App.Platform`; without a call they use `process.platform` when the runtime has one (tests, tooling) and `win32` otherwise, and `web`/unknown values leave them unchanged. `sameSegment` folds case only on win32: macOS APFS is usually case-insensitive but may be case-sensitive, so darwin compares exactly like linux - the safe direction, which never conflates two distinct folders. `parentPath` keeps the separators as written and, on POSIX, the leading `/` (`/home/user` -> `/home`, `/home` -> `/`, `/` -> `""`). `validateDirectory` requires a drive or UNC path on win32 and a leading `/` on POSIX, and rejects wildcards and control characters everywhere.

### 4.3 `src/fs.js` — Process only

```js
createFs(Process, { platform }) -> {
  localAppData():     Promise<string | null>     // cached data folder of the OS: %LOCALAPPDATA% | ~/Library/Application Support | ${XDG_DATA_HOME:-~/.local/share}
  exists(path):       Promise<boolean>           // cmd.exe `if exist` | sh `test -e`
  isDirectory(path):  Promise<boolean>           // cmd.exe `if exist <path>\` | sh `test -d`
  mkdirs(path):       Promise<Result>            // cmd.exe `mkdir` | sh `mkdir -p`
  isEmpty(path):      Promise<boolean>           // `dir /b /a` | `ls -A`; an existing directory with no entries (hidden included); false for a file or a missing path
  removeTree(path):   Promise<Result>            // `rd /s /q` | `rm -rf "$1"`; "delete.locked" on a sharing violation; a drive/share root or `/` is refused
  copyTree(src, dst): Promise<Result>            // robocopy ... (xcopy only when robocopy cannot start) | `cp -R -p -n` after the destination guards; never overwrites
  gitInit(dir):       Promise<Result>            // git init -b main, plain git init on an old git; "git.missing" when the program cannot start
  isGitRepo(dir):     Promise<boolean>           // git -C <dir> rev-parse --git-dir
}
```

`platform` is optional. `init.js` passes `App.Platform` (`types/opencode.d.ts:10141`, `"windows" | "macos" | "linux" | "web"`); tests and tooling pass nothing and get `process.platform`; with neither, `createFs` probes the host once (`cmd.exe /c exit 0`, then `uname -s`) and defaults to `win32` when nothing answers. The branch is resolved once per instance.

Why `Process` and not `fs/promises`: the Rune VM exposes no Node `fs` or `path` module and no `process` global. `require()` resolves only `@opencode/plugin`, `@opencode/ui` and script-relative files (rune-psychoscript's `require.rs`), so `fs/promises` and `path` cannot even be imported. `ProcessService` (`types/opencode.d.ts:9881-9887`) is the only service that can touch arbitrary paths (the Workspace service is confined to the active workspace, §2), and `ProcessSpec` (`types/opencode.d.ts:6348-6352`) takes `program` and `args` "passed as they are, without a shell".

**Windows branch (unchanged).** `cmd.exe` and `robocopy`, every token a separate argument and never one command string: the host quotes each argument, so a single `if exist "<path>" ...` string would break on a path with a space (the root is `Scratch Chat`). `exists`/`isDirectory` use `if exist`, `isEmpty` uses `dir /b /a`, `mkdirs` uses `mkdir`, `removeTree` uses `rd /s /q`, `copyTree` uses `robocopy /E /COPY:DAT /R:2 /W:1 /XN /XO /XC ...` (exit 0-7 is success, 8+ `copy.failed`). When robocopy cannot start at all, the copy retries with `xcopy /E /I /H /K /Y`; a robocopy that ran and failed is never retried.

**POSIX branch.** `sh -c` with the path as a positional argument (`$1`), never spliced into the script text, so a path can never be read as shell code. `exists`/`isDirectory` use `test -e`/`test -d`, `isEmpty` uses `ls -A`, `mkdirs` uses `mkdir -p`, `removeTree` uses `rm -rf "$1"`, and `copyTree` runs `cd "$1" && mkdir -p "$2" && cp -R -p -n . "$2"` after the same destination guards as Windows (a missing source leaves no half-made destination; `-n` keeps a file that appears in the race). Hidden files are included.

`checkPath` is platform-specific: on Windows it rejects the characters cmd.exe would expand, split or redirect (`" % & | ^ < >`, CR/LF, NUL); on POSIX it rejects only C0 control characters, because everything else travels as an argv entry. `checkAbsolute` then requires a drive or UNC root on Windows and a leading `/` on POSIX. Root guards are per OS too: `removeTree` refuses a drive or UNC share root on Windows and the normalized `/` on POSIX (`//`, `/./` and `/tmp/..` are all caught).

`localAppData()` is the base of the workspace root (`paths.joinPath(base, "Scratch Chat")`, §3) and of the default projects parent, so both follow the OS: `%LOCALAPPDATA%` (or `%USERPROFILE%\AppData\Local`) on Windows, `$HOME/Library/Application Support` on macOS, and an absolute `$XDG_DATA_HOME` or `$HOME/.local/share` on Linux.

### 4.4 `src/sdk.js`

```js
createSdk(Server) -> {
  location(directory):            Result<{directory, project:{id, canonical, directory}}>
  createSession({directory,title}): Result<{id, projectID, subpath, directory, title}>
  getSession(id):                 Result<session>
  messages(id):                   Result<array>
  moveSession(id, directory):     Result<null>     // maps 400 "Directory does not exist" to "move.directoryMissing"
  patchProject(id, patch):        Result<project>
  initVcs(directory, provider):   Result<"initialized" | "already"> // 2xx → "initialized"; 409 → "already" (a repository is already there)
  listProjects():                 Result<array>
}
```

All paths pass through `Server.EncodeUri` for query strings; `Server.RequestAsync` handles auth.
Non-2xx → `{ok:false, code:"http.error", detail: response.text}`; no response → `"network.error"`.

### 4.5 `src/state.js`

```js
createState({ Store }) -> {
  settings(): { root, location, initGit, showTitlebarActions }   // initGit defaults to true; showTitlebarActions to false
  updateSettings(patch): void
  Changed: Signal                                // ctx signal; call Changed.Fire() after a write
  renamedProjectIds(): string[]                  // projects already renamed to "Scratch Chats"
  markRenamed(projectId): void
}
```

Store names stay `settings` (global) and `bookkeeping` (global), declared in `plugin.toml`; the
module also exports its pure helpers (`normalizeSettings`, `applySettingsPatch`, `sameSettings`,
`normalizeBookkeeping`, `sameBookkeeping`, `addRenamedProject`). `bookkeeping` holds `{renamed}`
only: the projects already renamed to "Scratch Chats".
`root` default is resolved lazily (`<per-OS data folder>/Scratch Chat`, §4.3) and stored on first use.
The server is the source of truth for sessions/projects; the store holds preferences and retry
bookkeeping only. `showTitlebarActions` defaults to false: it is the manual override for the
titlebar items, because hiding them only in the sidebar layout is not possible with the supported
API (§4.10).

### 4.6 `src/workspaces.js`

```js
createWorkspaces({ sdk, fs, state, Layout, Sessions, now }) -> {
  ensureRoot():                 Promise<Result<{root, created:boolean, git:boolean}>>
  newScratchChat({title,prompt}): Promise<Result<{directory, sessionId:null}>>
  open(directory, prompt?):     void             // Layout.OpenDraft({directory, prompt})
  list():                       Array<{session, directory, inside:boolean, atRoot:boolean}>
}
```

- `ensureRoot` → resolve root (settings or default), `mkdirs`, then decide git by the exact
  existence of `<root>\.git` (joined by `paths.joinPath`, so the separator follows the platform; an ancestor repository does not count), `gitInit` if missing and
  verify with `isGitRepo` afterwards. The default root is persisted only once its folder exists; a
  failure carries its code and the root as `detail`. Single-flight: concurrent callers share one
  run, so `git init` and the persist happen once. Never touches anything else in the root.
- `newScratchChat` → `ensureRoot`, pick the folder name (`paths.workspaceName` over the folders in
  the root it can see — use `exists` per candidate), `mkdirs`, then `Layout.OpenDraft`. No session is
  created and no dialog is shown.
- `open` opens a draft only for a directory at or inside the current root; `list` reads the cached
  sessions at or inside it (`atRoot` marks the root itself) and never touches the disk.

### 4.7 `src/projects.js`

```js
createProjects({ sdk, fs, state, Layout }) -> {
  defaultLocation():              Promise<string | null>  // saved location || parent of root || <localAppData>\Scratch-Chat-Projects
  checkTarget({name, location}):  Promise<Result<{directory, exists:boolean}>>
  create({name, location}):       Promise<Result<{directory, git:boolean, warning?, warningDetail?}>>
}
```

Paths above written with `\` are joined by `paths.joinPath`, which uses the platform's separator.
Every store read goes through `safeSettings` (a store that throws reads as `{}`). `usableRoot`
accepts the saved root only when it passes `validateDirectory` and is a real directory.
`defaultLocation` never suggests the scratch root or a folder under it: a saved valid location
outside the root wins, then the root's parent, then `<localAppData>\Scratch-Chat-Projects` (dropped
too when it falls inside the root); nothing left is `null`. It never persists the choice.

`checkTarget` validates name and location (a carried failure keeps its `detail`), makes sure the
default parent exists (only when the location is exactly `<localAppData>\Scratch-Chat-Projects`) and
reports whether the target folder is already there. `create` → `checkTarget` → refuse an existing
folder (`name.exists`) → `mkdirs` → repository → `Layout.OpenDraft` inside try/catch (a host refusal
to open a tab is not a failed create). `initGit` from settings (default true) decides whether any
repository work runs - an explicit false means no local git, no server call and no warning. When
it runs, `fs.gitInit` runs locally first and `sdk.initVcs` is the fallback (it also registers the
project). A failed repository does **not** roll the folder back:
the Result is `ok` with `git:false`, `warning:"git.failed"` and `warningDetail` (the local git
reason when there is one), and the UI says the project has no repository.

### 4.8 `src/convert.js`

```js
createConvert({ sdk, fs, state, Sessions }) -> {
  plan(sessionId, {name, location}): Promise<Result<{from, to, session, reused:boolean, variant}>>
  run(plan):                         Promise<Result<{variant, directory}>>
}
```

`plan` validates: session exists, not `busy`, `from` is the root itself or strictly inside it (the
root is the `move` variant, a chat folder the `copy` variant), name and location are valid, the
location exists (`path.missing`) and is a folder (`path.notDirectory`), `to` =
`<location>\<name>` does not overlap the root (`overlapsRoot`: the root itself, a folder under it
or an ancestor wrapping it), for a copy `to` and `from` do not overlap in either direction, and the
destination is free (`inspectDestination`): missing is fine, an existing **empty** folder is reused
(`reused`), a file is `path.notDirectory` and a non-empty folder `target.exists`.

`run` re-inspects the destination (a folder that filled up meanwhile is refused, not merged) and
follows the planned variant. Copy: `copyTree`, verify `to` is a directory, ensure a repository,
`moveSession` → `getSession` confirmation; a partial copy or a failed git is rolled back
(`removeTree`) only when the folder was not reused. Move (the old Adopt): `mkdirs` when the
destination is missing (an empty folder is reused untouched), ensure a repository, `moveSession`
→ `getSession` confirmation; a failed step before the move rolls back only a folder this call
created, never a reused one. `ensureRepository` walks up for an existing `.git` (a worktree's is a
file) and only runs `gitInit` when no ancestor owns a work tree; a failed git is `git.failed`.
Once `moveSession` was asked nothing is deleted: the session may already point there. On a failed
move: the copy variant keeps the copy and returns `{ok:false, code:"move.failed", detail:<copy
path>}` so the user keeps their files, the move variant keeps `session.notFound`/`session.busy`
when the server reports them and `move.failed` otherwise; the source is never deleted.

`errorField(code)` (exported) maps `target.exists` and `name.*` to the name field,
`convert.sameFolder` and `path.*` to the location field, and every other code to no field.

### 4.9 `src/commands.js`

```js
register(ctx, deps) -> void
```

| id | title key | bind | order | enabled |
|---|---|---|---|---|
| `new` | `command.new.title` | `mod+alt+shift+n` | 10 | always |
| `project` | `command.project.title` | `mod+alt+shift+m` | 11 | always |
| `convert` | `command.convert.title` | `mod+shift+c` | 12 | routed session at the root or strictly inside it, and not busy |
| `settings` | `command.settings.title` | — | 13 | always |

Ids are namespaced by the host as `scratch-chat.<id>`. `commands.js` calls into `workspaces`,
`projects`, `convert` and `ui`; it owns no logic of its own. `mod` is `Ctrl` on Windows/Linux and
`Cmd` on macOS. No default bind is the plain `Ctrl+Alt+<letter>` form: on Windows AltGr sends that chord and a
focused editor receives it as text (`features/terminal-surface/src/input.rs:74-75`,
`apps/desktop/src/surfaces/browser/prompts/keys.rs:69`). `mod+alt+p` is the host's DemoPause off
Windows (`crates/opencode-ui/src/keymap/mod.rs:302`) and `mod+shift+a` is Auto-accept permissions.

The chords live in `src/keybinds.js`, one frozen map read by the commands and the menubar (the
same chords as before); `settings` has no bind (palette only) and the settings page shows the
effective bind the host reports. The Settings command opens the page inside try/catch: a failure
is a toast, never a throw.

### 4.10 `src/ui.js`

```js
createUi(ctx, deps) -> {
  refresh(): void
  openStartProject(): void
  openConvert(sessionId?, from?): void
  canConvert(): boolean
}
```

Surfaces:
- Registers nothing at `home.main`: the Home route is the host's alone, with no card, wrapper
  or gap of ours.
- Copy: clear titles and no subtitle that restates them; the fields and the primary button say what
  happens, errors and validation say what is wrong, and `draft` never appears in the UI (it is the
  host's word, kept only in this document and in `FINDINGS.md`).
- `sidebar.section`: exactly two native-looking rows - `New scratch session` with `prompt` →
  `newScratchChat`, and `New project` with `grid-plus` → the start-project dialog. No header, no
  list, no divider; their slot is decided by `PLACEMENT` in `src/section.js` alone. The shortcut
  chip mounts only while the pointer is over its row: `ctx.CreateSignal()` gives `hovered`,
  `hoveredRow` holds the row id, `onHover` sets it on enter and clears it on leave,
  `connect(hovered, refresh)` re-renders the section, and each row renders
  `ui.keybind({ command })` (`scratch-chat.new` / `scratch-chat.project`) or `null`. The chip shows
  the effective binding, never a literal chord: `src/keybinds.js` stays the single source of the
  defaults. Nothing is mounted at rest, so no width is reserved and the label truncates only during
  the hover; the contract gives no per-row focus event, so keyboard focus does not mount it
  (LIMITATIONS §20).
- `AddTitlebarItem` `new-chat` then `new-project`, in that registration order: the two pills
  ("New chat" with `prompt`, "New project" with `grid-plus`) repeat the sidebar rows' handlers. The
  host draws them at the titlebar's end, after its `+`, in a horizontal layout, and at the foot of
  the sidebar with side tabs; it owns that placement and never tells the plugin the layout. `show`
  is gated by `titlebarVisible(settings)` from `src/titlebar.js` (it returns `null` when the
  setting is off). `showTitlebarActions` defaults to false, so they are hidden unless the user
  turns them on; when on, the vertical layout shows the duplicate. Hiding them only there is not
  possible with the supported API: there is no slot cleanup (`SlotSpec` is only
  `{id, at, order, render}`, d.ts:7874-7883; the only dispose is `ctx.Disposing` at the half
  level), a layout change does not bump the plugins epoch (slots.rs:555-562, redraw.rs:51-56), and
  `show` receives no placement information (slots.rs:568). `title` is the full sentence plus the
  effective chord in parentheses (`withShortcut`, which reads `Commands.Keybind`), never the label:
  the pill would widen and the vertical titlebar has no room; an unbound command leaves the text
  alone.
- `AddComposerPill` `convert-pill` (order 5): the Convert capsule above the composer, with
  `folder-add-left`, the short label `pill.convert` and `session.convert` as its accessible title.
  It shows when the pill's session is the root itself or a folder strictly inside it and is not
  busy (`actions.canConvert`); `run` opens the convert dialog for that session and directory.
- Settings page `settings` (`AddSettingsPage`): root path + Reveal + Change, the `initGit` switch,
  the `showTitlebarActions` switch (off by default), the new-chat and convert shortcuts read-only
  rows.
- Dialogs `start-project` and `convert`: `ui.dialogHeader`, labeled `ui.field` (with
  `ctx.CreateEditor`), folder row with a `PickDirectoryAsync` button, the final
  path previewed in `text-weak`, a primary button and a cancel button. Errors render as
  `status-danger` text with the translated code. Convert also refuses a destination at or under
  the scratch root (`targetInsideRoot`) and seeds its location with
  `usableProjectLocation`/`convertSeed`, never the root or a folder inside it. Each error shows
  under its field: a received code paints only the field `convert.errorField` names, the other
  field still validates its own text synchronously, and an empty field is neutral, not red.
  Typing recalculates the preview at once and the validation after a 150 ms debounce per field (a
  stale answer is dropped by its sequence number); Confirm stays disabled until the last disk
  check is `ok`. A missing error key falls back to `errors.network.error`. The Convert dialog
  serves both variants (move at the root, copy inside it); on success it closes and shows
  `toast.adopted` (move) or `toast.converted` (copy).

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

`init.js` drives it: one attempt at a time (single-flight), retried when `Sessions.Changed` fires
with sessions present (the project row only appears with the first session), and settled after an
`ok` result. `ensureNamed` answers ok for every case that needs no more work (renamed now, already
named, or already marked), so a success is final and a failure stays retryable.

### 4.12 Motion of the sidebar section

The host animates the sidebar with a `motion` helper (`apps/desktop/src/shell/view/sidebar.rs:122`)
and gives its native rows `.motion(GLIDE)` (`sidebar.rs:302,384,391,405`). Plugin slots are mounted
without a wrapper of the host's (`sidebar.rs:361-364`), so nothing animates the section unless the
plugin asks: `enter` and `layout` are `UiBoxProps` fields (`types/opencode.d.ts:997-1012`).

Decision: the section passes `enter: "fade"` and `layout: true`. The fade is declared, but the host
lands the first frame of a newly mounted slot, so no cross-fade is visible in practice; `layout`
still glides bounds changes (a sidebar resize) like the native rows. The plugin runs no manual
animation ticks: a per-frame timer costs work every frame and flickers against the host's own
compositor.

The shortcut chip adds no motion of its own: a mount or unmount driven by the hover signal changes
the row's content, and `layout: true` glides that bounds change like the native rows. At rest
nothing is mounted, so the label keeps the full row; the chip's width appears only during the hover
(LIMITATIONS §20).

### 4.13 `src/actions.js` — pure

```js
canConvert(session, root): boolean         // the root itself or a strict descendant; false when busy, without a directory or without a root
suggestedName(session, directory): string  // slug of the title, else the folder's leaf
```

`canConvert` is the one predicate behind the Convert command, the composer pill and the ≡ menu
item: no setting gates it (`showActions` is gone) and the root conversation counts.
`suggestedName` only seeds the dialog's name field.

## 5. i18n key namespace

`command.*`, `sidebar.*`, `titlebar.*`, `home.*`, `dialog.project.*`, `dialog.convert.*`,
`settings.*`, `common.*`, `toast.*`, `session.*`, `pill.*`, `errors.<code>`. Every error code in §4.1
needs an `errors.<code>` entry in both locales; the two files hold 81 keys each and keep the same
keys in the same order (`test/i18n.test.js`).

## 6. Invariants

1. **Path safety.** A destructive operation on an existing folder (`removeTree`) requires
   `paths.isInsideRoot(root, path)` and `!samePath(root, path)`. A rollback may remove only a folder
   this call created, never a reused one, and never after the session move. No exceptions, no
   "trusted caller". The filesystem root itself is always refused, per OS: a drive or UNC share
   root on Windows, the normalized `/` on POSIX.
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
10. **Reactive `show`, no layout knowledge.** A titlebar item's `show` runs again after
    `Contribution.Refresh` and after any signal the plugin fires, and it reads the settings on every
    call, so a settings write updates both items without a reload. The plugin is never told the
    window's layout: `show` cannot hide the items only in the vertical layout, where the host also
    draws them at the sidebar's foot. Automatic hiding there is not possible with the supported API
    (no slot cleanup, no plugin epoch on a layout change, no placement in `show`; §4.10), so
    `showTitlebarActions` is a manual override and defaults to false.
11. **No path in shell text.** A path is never spliced into a command string: Windows commands
    pass each token as its own argument to `cmd.exe`/`robocopy`, and POSIX commands are `sh -c`
    scripts that read the path from a positional parameter (`$1`).

## 7. File ownership

| File | Owner |
|---|---|
| `plugin.toml`, `init.js`, `tsconfig.json`, `types/*` | orchestrator |
| `src/paths.js`, `src/fs.js`, `src/state.js`, `src/workspaces.js` | worker core |
| `src/sdk.js` | worker core |
| `src/projects.js`, `src/convert.js` | worker flows |
| `src/commands.js`, `src/ui.js`, `locales/*` | worker ui |
| `test/*`, `docs/*`, `README.md`, `README.es.md`, `scripts/*` | worker docs |

Install surfaces: `scripts/install.ps1` (Windows) and `scripts/install.sh` (macOS/Linux, same payload and destination guards) copy the runtime files to `<Data>/plugins/<id>`; `scripts/pack.ps1` builds the zip and ships both. `install.sh` needs LF endings, so a `.gitattributes` (none exists yet) must pin `*.sh eol=lf` when it is added.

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

## Port decisions from V2 (2026-12-10)

One batch of V2's internal hardening was brought back into Rune. What came over, and what was
left on purpose:

### PORTADO

- **paths** - `parentPath`: the containing folder, `""` at a drive/share root, separators kept.
- **fs** - `isEmpty`; `copyTree` never overwrites (a file at the destination is `path.notDirectory`,
  a non-empty folder `target.exists`, an empty one is reused); `removeTree` refuses a drive or UNC
  share root; relative paths are `path.notAbsolute` while `checkPath`/`path.illegal` stay exactly as
  they were; `gitInit` runs `git init -b main` and falls back to `git init` on an old git.
- **state** - `initGit` (default true); the pure helpers exported (`normalizeSettings`,
  `applySettingsPatch`, `sameSettings`, `normalizeBookkeeping`, `sameBookkeeping`,
  `addRenamedProject`); the stores are still `settings` and `bookkeeping`, now `{root, location,
  initGit}` and `{renamed}` (`showActions` and `pendingDeletes` are gone).
- **sdk** - `initVcs` tells a 409 (`"already"`) from a 2xx (`"initialized"`); both are success.
- **projects** - `safeSettings`; `usableRoot` and the saved-location rules of `defaultLocation`;
  `create` honours `initGit`, tries local git first and the server `vcs` as fallback, reports
  `warningDetail`, and opens the draft inside try/catch.
- **convert** - one plan/run for both variants: a root conversation is moved, a chat folder is
  copied; `path.missing`/`path.notDirectory`; `overlapsRoot` and bidirectional source/target
  overlap for a copy; `inspectDestination` (empty folder reusable, file, non-empty); `reused`
  tracked and the destination re-inspected in `run`; rollback of a partial copy and of a failed git
  only when the folder was not reused (the move rolls back only a folder it created);
  `ensureRepository` skips a nested repository; `git.failed`; nothing is deleted after
  `moveSession`; `errorField` sends `convert.sameFolder` to the location field.
- **workspaces** - `ensureRoot` is single-flight and persists the default root only after the
  folder exists; git is decided by the exact existence of `<root>\.git` (the post-init verification
  stays); failures carry the root as `detail`; the module is now only `ensureRoot`,
  `newScratchChat`, `open` and `list`.
- **group/init** - the rename retries when sessions appear, one attempt at a time, and settles
  after a success.
- **commands/menubar/keybinds** - `src/keybinds.js` is the single source of the chords (same
  chords as before); four commands (new, project, convert, settings), Settings without a bind; the
  Settings command fails soft.
- **ui** - the Convert destination is validated against the root; `usableProjectLocation`/
  `convertSeed` seed the location; per-field errors validate themselves and an empty field is
  neutral; the `initGit` row; one Convert dialog for copy and move, with `toast.converted` (copy)
  and `toast.adopted` (move). The debounce and sequence numbers, the Confirm timing, the
  `errorText` fallback, the disposition and the pill are unchanged; `session.header` and the
  `showActions` row are gone.
- **actions/Convert** - one `canConvert(session, root)`: the root itself or a strict descendant,
  never when busy. Convert absorbs Adopt (the root conversation is moved, an inside one copied),
  so the palette has one entry and the pill shows for both.
- **the 4 shared texts** - `command.new.title`, `settings.shortcut`,
  `command.convert.description` and `errors.copy.partial` now match V2.

### NO PORTADO

- **Composer pill** - ambiguous: the Rune tree still registers it.
- **New slots `window.bottom`, `session.location.menu`/Copy path** - Rune's own slot is
  `sidebar.section`.
- **CSS/icons/`window-bottom`** - Rune supports no injected CSS; its icons are already covered.
- **`format.*` helpers** - no consumer in Rune.
- **main/Ipc** - that is V2's two-process host.
- **Multi-server and `server.unavailable`** - Rune's contract exposes one server per window.
- **Renaming the store to `prefs`** - it would lose the saved settings.
- **`error.unknown` fallback** - Rune falls back to `errors.network.error`.
- **`failureMessage`/detail in toasts** - Rune toasts show the translated code only.
- **Form reset, retry without editing, Confirm by pure validation** - Rune is stricter: it debounces
  and keeps Confirm disabled until the disk check passes.
- **Root text field in settings** - Rune uses the folder picker.
- **Shortcut-row reactivity** - the page reads the bind at render time; no separate reactive row.
- **`.gitattributes`** - none exists in the repo yet; `scripts/install.sh` needs LF endings, so when one is added it must pin `*.sh eol=lf`. (`os` is no longer in this list: the host does filter by it - `opencode-plugin-runtime/src/boot.rs`, `runs_here` - and `plugin.toml` declares `os = ["windows", "macos", "linux"]`, contract 1.15; only Windows has been verified live, macOS and Linux still need real validation.)
- **npm/Vite/CI tooling, `STATUS`, `ROADMAP`** - V2-specific.

