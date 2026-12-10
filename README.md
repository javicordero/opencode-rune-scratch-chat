# Scratch Chat

English · [Español](README.es.md)

Scratch Chat is a native plugin for **OpenCode Rune** that turns "start a scratch conversation"
into one click. Every scratch chat gets its own folder inside a single workspace root that holds
one `.git`, so the app sees one project - renamed **Scratch Chats** - while each conversation works
in a directory of its own. From there a conversation can be promoted into a real project, and a
real project can be started anywhere.

## Related plugins

- [Scratch Chat for OpenCode Desktop (V2)](https://github.com/javicordero/opencode-scratch-chat) - the sibling plugin, for the desktop app.
- [Scratch Chat for Rune](https://github.com/javicordero/opencode-rune-scratch-chat) - this plugin.

## Why Scratch Chat

OpenCode is built around projects, and by default it wants one before the agent can start a
conversation. Scratch Chat covers that gap inside the app: one shared scratch workspace, one folder
per conversation, and a way to turn a conversation into a project without losing its context.

## What it does

- **New scratch session** - a folder of its own under the shared root, and a new chat opened in it.
  No dialog.
- **New project** - a name and a location, one new folder, a repository, and a chat inside.
- **Convert to Project** - promotes a scratch conversation into a project folder of its own: a chat
  folder inside the root is copied and the session moved into the copy; a conversation sitting at
  the root itself is moved into `<location>\<name>`. The id and the history stay, and the source is
  never deleted.
- **Scratch Chats group** - the root's project is named once, so every conversation under it belongs
  to the same group.
- The interface ships in English and Spanish.

## Screenshots

![Sidebar with the two Scratch Chats action rows above the Scratch Chats group](docs/screenshots/01-sidebar-light.png)

![The Convert capsule above the composer](docs/screenshots/03-pill-light.png)

![The plugin's settings page](docs/screenshots/09-settings-light.png)

| Capture | Shows |
| --- | --- |
| [`01-sidebar-light.png`](docs/screenshots/01-sidebar-light.png) | The sidebar with the two action rows above the Scratch Chats group, light theme |
| [`02-sidebar-dark.png`](docs/screenshots/02-sidebar-dark.png) | The same, dark theme |
| [`03-pill-light.png`](docs/screenshots/03-pill-light.png) | The Convert capsule above the composer, light theme |
| [`04-pill-dark.png`](docs/screenshots/04-pill-dark.png) | The same, dark theme |
| [`05-menu-horizontal-light.png`](docs/screenshots/05-menu-horizontal-light.png) | The ≡ menu open in a horizontal layout, light theme |
| [`06-menu-horizontal-dark.png`](docs/screenshots/06-menu-horizontal-dark.png) | The same, dark theme |
| [`07-dialog-project.png`](docs/screenshots/07-dialog-project.png) | The Start New Project dialog: name, location, path preview and primary button |
| [`08-dialog-convert.png`](docs/screenshots/08-dialog-convert.png) | The Convert to Project dialog: source folder, name, location, preview and primary button |
| [`09-settings-light.png`](docs/screenshots/09-settings-light.png) | The settings page: root with Show/Change, the Git switch and the shortcut rows |
| [`10-settings-dark.png`](docs/screenshots/10-settings-dark.png) | The same, dark theme |
| [`11-narrow.png`](docs/screenshots/11-narrow.png) | A narrow window: the sidebar collapses and the rows have no room |
| [`12-many-tabs.png`](docs/screenshots/12-many-tabs.png) | Many tabs open in the window strip |

## Where each action lives

| Surface | What it shows |
| --- | --- |
| Sidebar, left column (`sidebar.section`) | Two rows under the native actions: **New scratch session** and **New project** |
| Composer pill (`convert-pill`) | The **Convert** capsule above the input, while the conversation is the root itself or a folder inside it and is not busy |
| ≡ menu | **New scratch session**, **New project** and **Convert to Project** (under File on Windows and Linux, in the app menu on macOS) |
| Command palette | Four commands in the group **Scratch Chats**: New scratch chat, Start New Project, Convert to Project, Scratch Chat Settings |
| Settings page | Root folder with Show/Change, the Initialize Git switch and the two shortcut rows |
| Dialogs | Start New Project and Convert to Project |

The conversations themselves stay in the host's lists and tabs; the plugin adds the rows, the
pill, the menu items, the commands and the settings page.

## Requirements

- **OpenCode Rune** with the plugin contract **1.15** or newer (`contract = "1.15"` in
  `plugin.toml`).
- **Windows.** The filesystem layer shells out to `cmd.exe` and `robocopy`; other platforms are not
  tested and not supported.
- **Git** on `PATH`. It initializes the root repository, the target of a conversion and the
  repository of a new project.

## Install

It is a per-user install and needs no administrator rights. [docs/INSTALL.md](docs/INSTALL.md)
covers the three routes: the dev loop (`--plugin-dir`, nothing installed), the per-user install with
[scripts/install.ps1](scripts/install.ps1), and the uninstall with
[scripts/uninstall.ps1](scripts/uninstall.ps1), plus the trust prompt and how to verify the plugin
loaded.

### Install with your AI agent

Copy this prompt into your AI agent:

```text
Install the Scratch Chat plugin for OpenCode Rune. If you do not have the repository yet, clone https://github.com/javicordero/opencode-rune-scratch-chat (or download and unpack its archive) first. Then copy the plugin folder (the repository root, the one with plugin.toml) to %APPDATA%\rune-opencode\plugins\scratch-chat\, creating the folder if needed and leaving plugin.toml directly inside it. Do not delete anything outside %APPDATA%\rune-opencode\plugins\scratch-chat\. When you finish, tell me to restart OpenCode Rune and to accept the trust prompt (Enable plugin "Scratch Chat"? -> Enable).
```

## Flows

### New scratch session

Ensures the root exists (with its `.git` if it is missing), picks a free `<YYYY-MM-DD>-<slug>`
folder, creates it and opens a new chat there. No dialog. The folder is `<date>-chat` today (or
`-chat-2`, `-chat-3`… when taken), because the action passes no prompt and the slug falls back to
`chat`. It shows **Scratch chat ready**. If Git is missing the root cannot get its repository: it
reports that Git is not installed and opens no conversation.

### New project

The dialog asks for a name and a parent location (with a folder picker), previews the final path,
and keeps the primary button disabled until the check passes. It creates exactly one folder under
an existing parent, runs `git init` in it and opens a chat there.

- The location defaults to a usable parent outside the scratch root: the saved choice, the root's
  parent, or `%LOCALAPPDATA%\Scratch-Chat-Projects`.
- A folder that already exists is refused (*That folder already exists. Choose another name.*).
- `git init` is **non-blocking**: if Git is missing or the folder refuses it, the folder and its chat
  are still created and a notice says **Project created without a Git repository**. Nothing is
  rolled back.
- The **Initialize Git in new projects** switch can turn repository creation off entirely; then no
  repository is made and no warning is shown.

### Convert to Project

Opened from the pill, the ≡ menu or the palette. The dialog shows the source folder, a name, a
destination location (with a folder picker) and the final path preview. It handles both scratch
origins: a conversation in a folder inside the root and one sitting at the root itself.

- The conversation must exist, must not be busy, and its folder must be the root itself or a
  folder inside it.
- The destination must be an existing folder; it cannot be the root, a folder inside it or an
  ancestor that wraps it. A copy also cannot overlap the source in either direction. It must be
  free: a missing folder is fine, an existing empty folder is reused, a file and a non-empty folder
  are refused.
- A conversation in a folder inside the root: the folder is copied to `<location>\<name>`, the copy
  gets a repository if it has none, and the session is moved into the copy.
- A conversation at the root itself: `<location>\<name>` is created (or an existing empty folder is
  reused), it gets a repository if it has none, and the session is moved into it.
- Both cases check that the server reports the new directory, and keep the id and the history. The
  copy ends with **Converted to a project: <name>**; the move ends with **Moved into its own
  folder**.
- **The source is never deleted, and nothing is deleted after the move.** If the copy or the move
  fails, the message says what happened. A partial copy is rolled back only when it was not a
  reused folder and only before the session move; in the move case only a folder created by that
  run is removed, and only before the move. Once the move has been requested nothing is deleted,
  because the session may already point there.

## How it lays out your files

```text
%LOCALAPPDATA%\Scratch Chat\            <- the workspace root (changeable in the settings page)
  .git\                                 <- created once, no commits, no remote
  2026-12-08-my-chat\                   <- one conversation
  2026-12-08-chat-2\
  2026-12-09-another\                   <- one working directory per conversation
```

- The folder name is `<YYYY-MM-DD>-<slug>`: the local date and a slug of the title or first prompt
  (`chat` when there is none), with `-2`, `-3`… when the name is taken.
- The plugin writes **only** `.git` and conversation folders at the root: no `AGENTS.md`, no
  `.gitignore`, no marker file. It never deletes the root or a conversation folder: a failed
  conversion can only remove a folder it created itself, before the session move.
- The root's project is renamed once to **Scratch Chats**; a later rename by the user is left alone.
  The group only looks grouped when the sidebar is grouped by project - that is a host setting
  ([docs/LIMITATIONS.md](docs/LIMITATIONS.md), item 8).

## The trust boundary

**Scratch Chat is an organizational separation of folders, not a security sandbox.** One root means
one git worktree: tools resolve relative paths from the conversation folder, but nothing stops an
agent from reading or writing elsewhere inside the root, and an `AGENTS.md` at the root would
reach every chat. The full list of limits is in [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## Settings

The plugin's settings page holds:

| Setting | Default | What it does |
| --- | --- | --- |
| Root folder | `%LOCALAPPDATA%\Scratch Chat` | Where conversations live. Created on first use. **Show** opens it in Explorer; **Change** picks another folder. |
| Initialize Git in new projects | On | Runs `git init` when New project creates a folder. Off creates the folder with no repository and no warning. |
| New scratch chat shortcut | - | Shows the effective chord; read-only. |
| Convert to Project shortcut | - | Shows the effective chord; read-only. |

Change or clear the shortcuts in **Settings › Shortcuts** of the host; the plugin's rows only
display them.

## Keyboard shortcuts

`mod` is `Ctrl` on Windows and Linux and `Cmd` on macOS.

| Action | Windows / Linux | macOS | Where it shows |
| --- | --- | --- | --- |
| New scratch session | `Ctrl+Alt+Shift+N` | `Cmd+Alt+Shift+N` | Palette, ≡ menu, plugin settings page, Settings › Shortcuts |
| Start New Project | `Ctrl+Alt+Shift+M` | `Cmd+Alt+Shift+M` | Palette, ≡ menu, Settings › Shortcuts |
| Convert to Project | `Ctrl+Shift+C` | `Cmd+Shift+C` | Palette, ≡ menu, plugin settings page, Settings › Shortcuts |
| Scratch Chat Settings | none | none | Palette, Settings › Shortcuts |

The plugin settings page draws shortcut rows only for New scratch session and Convert to Project;
Start New Project and Scratch Chat Settings are rebound in Settings › Shortcuts.

No default binding uses a plain `Ctrl+Alt+<letter>`: on Windows AltGr sends `Ctrl+Alt`, and a
focused text field (the composer, a dialog's name field) receives the chord as typed text before
the window-wide shortcut runs. That is why Convert uses `Ctrl+Shift`, and why New and Project add
Shift. New project also avoids `mod+alt+p`, which the host binds to DemoPause off Windows.

## Development

There is no build step: the plugin is plain CommonJS, loaded as it is on disk.

```powershell
# Load the folder directly, reload on save
& "$env:LOCALAPPDATA\Programs\OpenCode Rune\opencode-desktop.exe" --plugin-dir "<repo>" --plugin-hot
```

Headless contract check: `--snap` and `--plugin-index` load every plugin and print what each one
registers, without a window, without onboarding and without writing anything.

```powershell
$env:RUNE_DIRS_ROOT = "$env:TEMP\opencode\snap-$PID"
& "$env:LOCALAPPDATA\Programs\OpenCode Rune\opencode-desktop.exe" `
  --plugin-dir "<repo>" --plugin-index --snap "$env:TEMP\opencode\snap.png" 2>&1 |
  Select-String "plugin index:"
```

The output lists plugins (state and origin), commands, slots, panels, popovers and settings pages.
Dialogs are not listed there; open them in a windowed run to see them. Never point a windowed
`RUNE_DIRS_ROOT` run at a scratch directory: a release build starts no sidecar and talks to your own
server.

### Repository layout

```text
init.js      window half: wiring only (services -> modules)
app.js       app half: the menubar, through the scratch-chat.actions contract
src/         paths, fs, sdk, state, workspaces, projects, convert, group,
             commands, ui, actions, keybinds, menubar, section
locales/     en.json, es.json
test/        node:test suites for the pure layers
types/       host type declarations
docs/        architecture, parity, limitations, install, findings, screenshots, release notes
scripts/     install, uninstall, pack, validate
plugin.toml  manifest: id, version, contract 1.15, stores
```

Architecture and module contracts: [docs/ARCH.md](docs/ARCH.md).

## Documentation

| Document | What it covers |
| --- | --- |
| [docs/INSTALL.md](docs/INSTALL.md) | Dev loop, per-user install, uninstall, trust prompt, verification, troubleshooting |
| [docs/PARITY.md](docs/PARITY.md) | The UI specification: surfaces, every visible text, icons, shortcuts, visibility rules and errors |
| [docs/ARCH.md](docs/ARCH.md) | Architecture, module contracts and the verified host facts behind them |
| [docs/LIMITATIONS.md](docs/LIMITATIONS.md) | What the host API cannot do and what the plugin cannot replicate |
| [docs/FINDINGS.md](docs/FINDINGS.md) | The evidence register from probing the host |
| [docs/RELEASE-0.1.0.md](docs/RELEASE-0.1.0.md) | The 0.1.0 release notes |
| [docs/screenshots/README.md](docs/screenshots/README.md) | Index of the screenshots |
| [CHANGELOG.md](CHANGELOG.md) | Release notes |

## License

MIT, see [LICENSE](LICENSE).
