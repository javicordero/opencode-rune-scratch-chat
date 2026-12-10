# Scratch Chat

English · [Español](README.es.md)

A native plugin for **OpenCode Rune** that starts a conversation without a project of its own
and turns it into one when it earns it.

Source code and issues:
[javicordero/opencode-rune-scratch-chat](https://github.com/javicordero/opencode-rune-scratch-chat).

### Related plugins

- [Scratch Chat for OpenCode Desktop (V2)](https://github.com/javicordero/opencode-scratch-chat) - the sibling plugin, for the desktop app.

## Why Scratch Chat

OpenCode is built around projects, and by default it wants one before the agent can start a
conversation. The usual workaround was to iterate in ChatGPT or Claude, craft the prompt, and then
carry it into OpenCode. Why not do the whole process in OpenCode?

Scratch Chat covers that gap inside Rune: one shared scratch workspace, one folder per
conversation, and a way to turn a conversation into a project without losing context.

## What it does

- **New scratch chat.** Starts a conversation without an associated project: a folder of its own
  under the shared root, opened as a new chat. No dialog.
- **New project.** Asks for a name and a location, creates the folder and opens a new empty chat
  inside, ready to work.
- **Convert to Project.** Turns the open scratch chat into a project of its own. A conversation in
  a folder inside the root is copied and the session moved into the copy; a conversation sitting
  at the root itself is moved into `<location>\<name>`. The id and the history stay.
- **Scratch Chats group.** The root's project is renamed once to **Scratch Chats**, so every
  conversation under it belongs to the same group.
- Available in English and Spanish.

Not every conversation needs to become a project: scratch chats stay as folders under the shared
root, and a project can be started at any time. Scratch Chat is open source (MIT).

## Demo

![Scratch Chat demo](docs/media/scratch-chat-rune-teaser.gif)

## Actions and shortcuts

Everything is in the palette group **Scratch Chats**; the two session actions also sit in the
sidebar, and the three main actions are in the ≡ menu.

| Action | Also on | Shortcut |
| --- | --- | --- |
| New scratch chat | Sidebar row, ≡ menu | `Ctrl+Alt+Shift+N` (macOS: `Cmd+Alt+Shift+N`) |
| Start New Project | Sidebar row, ≡ menu | `Ctrl+Alt+Shift+M` (macOS: `Cmd+Alt+Shift+M`) |
| Convert to Project | Composer pill, ≡ menu | `Ctrl+Shift+C` (macOS: `Cmd+Shift+C`) |
| Scratch Chat Settings | Settings page | none |

Where each surface lives:

| Surface | What it shows |
| --- | --- |
| Sidebar, left column (`sidebar.section`) | Two rows under the native actions: **New scratch session** and **New project** |
| Composer pill (`convert-pill`) | The **Convert** capsule above the input, while the conversation is the root itself or a folder inside it and is not busy |
| ≡ menu | **New scratch session**, **New project** and **Convert to Project** (under File on Windows and Linux, in the app menu on macOS) |
| Command palette | Four commands in the group **Scratch Chats**: new, project, convert and settings |
| Settings page | Root folder with Show/Change, the Git and titlebar switches, and the two shortcut rows |
| Dialogs | Start New Project and Convert to Project |
| Titlebar items | Off by default: two pills, **New chat** and **New project**, at the end of the titlebar in a horizontal layout; with side tabs the host also draws them at the foot of the sidebar |

The conversations themselves stay in the host's lists and tabs; the plugin adds the rows, the
pill, the menu items, the commands and the settings page.

The composer pill is hidden while the conversation is busy, and the ≡ Convert item is disabled
while the routed conversation cannot be converted. All three actions have default chords, and all
of them can be rebound or cleared in **Settings › Shortcuts** of the host; the rows in the plugin's
settings page are read-only. The host persists them in its own settings, not in `opencode.json`.

No default binding uses a plain `Ctrl+Alt+<letter>`: on Windows AltGr sends `Ctrl+Alt`, and a
focused text field (the composer, a dialog's name field) receives the chord as typed text before
the window-wide shortcut runs. That is why Convert uses `Ctrl+Shift`, and why New and Project add
Shift. New project also avoids `mod+alt+p`, which the host binds to DemoPause off Windows.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| Root folder | The OS data folder: `%LOCALAPPDATA%\Scratch Chat` on Windows, `~/Library/Application Support/Scratch Chat` on macOS, `${XDG_DATA_HOME:-~/.local/share}/Scratch Chat` on Linux | Where scratch chats live. Created on first use; change it at any time. **Show** opens it in your file manager, **Change** picks another folder. |
| Initialize Git in new projects | On | Runs `git init` when the New Project flow creates a folder. Off creates the folder without a repository and without a warning. |
| Show actions in the titlebar | Off | Adds the two titlebar pills. Enable it if you use horizontal tabs; in the vertical layout the same actions also appear at the foot of the sidebar. |
| New scratch chat shortcut | - | Display only; change or clear the chord in Settings › Shortcuts. |
| Convert to Project shortcut | - | Display only; change or clear the chord in Settings › Shortcuts. |

These preferences live in the plugin's own stores, `settings` and `bookkeeping` (declared in
`plugin.toml`), not in `opencode.json`.

## Requirements

- **OpenCode Rune** with the plugin contract **1.15** or newer (`contract = "1.15"` in
  `plugin.toml`; a newer 1.x host runs it).
- **Windows, macOS or Linux.** `plugin.toml` declares `os = ["windows", "macos", "linux"]`.
  Only Windows has been verified live; macOS and Linux are supported in code but still pending
  real validation.
- **Git** on `PATH`. It initializes the root repository, the target of a conversion and the
  repository of a new project.
- **Windows:** `cmd.exe` and `robocopy` ship with the OS, and **PowerShell 5.1** or newer runs the
  `.ps1` scripts in `scripts\`.
- **macOS and Linux:** `sh`, `bash` and **Git** run [scripts/install.sh](scripts/install.sh)
  (Git Bash is also valid on Windows).

## Install

It is a per-user install and needs no administrator rights: the plugin folder goes into Rune's
data folder for your OS: `%APPDATA%\rune-opencode\plugins\scratch-chat` on Windows,
`~/Library/Application Support/rune-opencode/plugins/scratch-chat` on macOS and
`${XDG_DATA_HOME:-~/.local/share}/rune-opencode/plugins/scratch-chat` on Linux.

From a clone or an unpacked zip, the script does the copy: `scripts/install.ps1` on Windows or
`scripts/install.sh` on macOS and Linux. You can also copy the folder by hand. Then restart Rune
and accept the trust prompt; `--plugin-dir` is only for development.
[docs/INSTALL.md](docs/INSTALL.md) has the long form, plus the uninstall and troubleshooting.

### Install with your AI agent

Copy this prompt into your AI agent:

```text
Install the Scratch Chat plugin for OpenCode Rune. If you do not have the repository yet, clone https://github.com/javicordero/opencode-rune-scratch-chat (or download and unpack its archive) first. Then copy the plugin folder (the repository root, the one with plugin.toml) into Rune's plugin folder: %APPDATA%\rune-opencode\plugins\scratch-chat on Windows, ~/Library/Application Support/rune-opencode/plugins/scratch-chat on macOS, or ${XDG_DATA_HOME:-~/.local/share}/rune-opencode/plugins/scratch-chat on Linux; create the folder if needed and leave plugin.toml directly inside it. Do not delete anything outside that plugin folder. When you finish, tell me to restart OpenCode Rune and to accept the trust prompt (Enable plugin "Scratch Chat"? -> Enable).
```

### Install from a clone or a zip

From a clone of the repository, the script does the copy:

```powershell
powershell -NoProfile -File scripts\install.ps1
```

```sh
scripts/install.sh
```

It installs into Rune's plugin folder for your OS (above), copying only what the app loads at
runtime: `plugin.toml`, `init.js`, `app.js`, `src/`, `locales/` and both READMEs. Both scripts
take the same options: `-Source`/`--source` points at an unpacked zip, `-Data`/`--data` at
another Rune profile, `-Force`/`--force` updates an existing install in place and
`-WhatIf`/`--dry-run` previews it:

```powershell
powershell -NoProfile -File scripts\install.ps1 -Source "$env:TEMP\scratch-chat" -Force -WhatIf
```

Or copy by hand: create Rune's plugin folder for your OS and put `plugin.toml`, `init.js`,
`app.js`, `src/` and `locales/` in it, with `plugin.toml` directly inside - not one level deeper.
Then restart Rune.

To update, replace those files (`-Force`/`--force` does it); your settings and conversations live
elsewhere and stay. To remove it on Windows, [scripts/uninstall.ps1](scripts/uninstall.ps1) deletes
the plugin folder and keeps the workspace root unless you pass `-RemoveWorkspaces`; on macOS and
Linux, delete the plugin folder by hand.

### The trust prompt

The first time Rune loads an installed plugin it has not approved, it asks: **Enable plugin
"Scratch Chat"?**, warning that the plugin can read and change your files, run programs and reach
the network. Choose **Enable** to run it, or **Not now** to skip it for this launch. Consent is
stored per plugin id and per file content (a SHA-256 of the installed files): a new version, or any
edit, asks again. A plugin loaded with `--plugin-dir` never asks.

Restart Rune after installing, then check **Settings > Extensions > Plugins** for
"Scratch Chat 0.1.0".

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
- `git init` is **non-blocking**: if Git is missing or the folder refuses it, the folder and its
  chat are still created and a notice says **Project created without a Git repository**. Nothing
  is rolled back.
- The **Initialize Git in new projects** switch can turn repository creation off entirely; then no
  repository is made and no warning is shown.

### Convert to Project

Opened from the pill, the ≡ menu or the palette. One dialog, with the source folder, a name, a
destination location (with a folder picker) and the final path preview, handles both scratch
origins: a conversation in a folder inside the root and one sitting at the root itself.

- The conversation must exist, must not be busy, and its folder must be the root itself or a
  folder inside it.
- The destination must be an existing folder; it cannot be the root, a folder inside it or an
  ancestor that wraps it. A copy also cannot overlap the source in either direction. It must be
  free: a missing folder is fine, an existing empty folder is reused, a file and a non-empty folder
  are refused.
- A conversation in a folder inside the root: the folder is copied to `<location>\<name>`, the
  copy gets a repository if it has none, and the session is moved into the copy.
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
  `.gitignore`, no marker file. It never removes the root or a conversation folder; a failed
  conversion can only remove a folder it created itself, before the session move.
- The root's project is renamed once to **Scratch Chats**; a later rename by the user is left
  alone. The group only looks grouped when the sidebar is grouped by project - that is a host
  setting ([docs/LIMITATIONS.md](docs/LIMITATIONS.md), item 8).
- **This is an organizational separation, not a security sandbox.** One root means one git
  worktree: file tools and the shell can reach every folder underneath it, and an `AGENTS.md` at
  the root applies to every chat. See [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## How it plugs into Rune

Rune is a desktop host and the plugin is a guest: plain CommonJS loaded from disk, with no build
step, no bundler and no `dist` to copy.

- **One process, no IPC.** The plugin runs in the same desktop process as the app: there is no
  main/renderer split and no Ipc bridge to marshal calls across, unlike the two-process OpenCode
  Desktop V2 plugin.
- **The host's filesystem.** The plugin never opens a file itself: `src/fs.js` asks the host's
  `Process` service to run the platform's shell tools (`cmd.exe` and `robocopy` on Windows, `sh`
  on macOS and Linux) and `git`, because the workspace file APIs are confined to the active
  workspace and the scratch root lives outside it.
- **The host's HTTP server.** Session and project calls go through `Server.RequestAsync`, which
  already knows the server's address and authentication; the plugin opens no connection of its
  own.
- **The host's UI kit.** Every surface is built from `@opencode/ui` nodes in slots the host
  publishes; the plugin ships no HTML or CSS and forks nothing.

`plugin.toml` is the manifest: id, version, `contract = "1.15"`, entry `init.js` (the window half)
and app `app.js` (the menubar half), plus two global stores, `settings` and `bookkeeping`.

## Development

There is no build step: the plugin is plain CommonJS, loaded as it is on disk.

```powershell
# Load the folder directly, reload on save
& "$env:LOCALAPPDATA\Programs\OpenCode Rune\opencode-desktop.exe" --plugin-dir "<repo>" --plugin-hot

# Pure tests
node --test test/*.test.js

# Headless contract check: load the plugin and print what it registers
$env:RUNE_DIRS_ROOT = "$env:TEMP\opencode\snap-$PID"
& "$env:LOCALAPPDATA\Programs\OpenCode Rune\opencode-desktop.exe" `
  --plugin-dir "<repo>" --plugin-index --snap "$env:TEMP\opencode\snap.png" 2>&1 |
  Select-String "plugin index:"
```

`--plugin-index` and `--snap` load every plugin and print what each one registers, without a
window, without onboarding and without writing anything. The output lists plugins (state and
origin), commands, slots, panels, popovers and settings pages; dialogs are not listed there, so
open them in a windowed run. Never point a windowed `RUNE_DIRS_ROOT` run at a scratch directory: a
release build starts no sidecar and talks to your own server.

[scripts/validate.ps1](scripts/validate.ps1) runs the same checks and, with `-WithServer`, exercises
the flows against a private server whose data lives under the temp folder.

### Repository layout

```text
init.js      window half: wiring only (services -> modules)
app.js       app half: the menubar, through the scratch-chat.actions contract
src/         paths, fs, sdk, state, workspaces, projects, convert, group,
             commands, ui, actions, keybinds, menubar, section
locales/     en.json, es.json
test/        node:test suites for the pure layers
types/       host type declarations
docs/        architecture, parity, limitations, install, findings, release notes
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
| [CHANGELOG.md](CHANGELOG.md) | Release notes |

## License

MIT, see [LICENSE](LICENSE).
