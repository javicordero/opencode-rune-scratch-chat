# Scratch Chat 0.1.0

Release notes for the first version in the repository. **Not published**: no remote, no tag, no
release page; this file records the artifact and what was checked.

## What it is

A native plugin for OpenCode Rune that makes "start a scratch conversation" one click. Each chat gets
a folder of its own inside a single workspace root with one `.git`: the app shows one project
("Scratch Chats") while conversations stay separate, and companion commands start real projects.

## Requirements

- OpenCode Rune with plugin contract 1.15 or newer (`contract = "1.15"`).
- Windows (`cmd.exe`, `robocopy`) with `git` on `PATH`.

## Install from the zip

`dist/scratch-chat-0.1.0.zip` holds exactly what gets installed: `plugin.toml`, `init.js`, `src\`,
`locales\`, `LICENSE`, `README.md`. Extract it, then run `scripts\install.ps1 -Source <folder>` or
copy `plugin.toml`, `init.js`, `src\` and `locales\` into `%APPDATA%\rune-opencode\plugins\scratch-chat`.

On first load Rune shows a trust prompt (a plugin can read and change files, run programs, reach the
network); choose **Enable**. Consent is keyed to the SHA-256 of the installed files, so editing any
asks again. Restart Rune if it was already running.

## First use

- **Ctrl+Alt+N** (sidebar row or palette) creates a folder under the root and opens a chat in it.
- Dialogs: a title, its fields and a primary button, with no subtitle restating them; errors and
  validation stay, and no user-facing text says `draft`.
- **Start New Project** (or the sidebar's *New project* row): name and parent folder. The default parent
  (`%LOCALAPPDATA%\Scratch Chat Projects`) is created when missing; a location you pick is not.
- **Convert to Project**: copies a chat, runs `git init` and moves the session with the flat
  `{directory}` payload the server expects; an existing target stays untouched (`target.exists`).
- **Adopt**: a session born in the root gets its own subfolder, keeping id and history.
- **Settings**: root path (Show, Change), row-actions switch, shortcut.
- **Sidebar block**: `Scratch Chats` header, the two action rows and the root's chats newest-first
  in a 240pt list with scroll; clicking a chat opens its tab.

## Changes

See [CHANGELOG.md](../CHANGELOG.md), entry `[0.1.0] - 2026-12-08`.

## Known limitations

The full list is in [LIMITATIONS.md](LIMITATIONS.md). In short:

- The default root is `%LOCALAPPDATA%\Scratch Chat`; the settings page can change it.
- **Start New Project** creates the default parent if missing; a picked location must exist.
- Organizational separation, not a sandbox: one root is one git worktree, and the file and shell
  tools reach everything inside it.

## Verification status

- 157 pure Node tests (`node --test test/*.test.js`): 157 pass, 0 fail.
- 15/15 headless checks (`scripts/validate.ps1` Phase A: index, four commands, three slots), also
  run against the extracted `dist` archive.
- 33/33 checks against an isolated server (`scripts/validate.ps1 -WithServer`), on a private port
  and database under the temp folder.

The sidebar block has windowed screenshots (`docs/screenshots/14-block-*.png`) and the dialogs show
without subtitles (`12-dialog-project.png`); **Convert** still has none, since the harness drives no
dialog. Manual test pending by maintainer: Convert to Project, Adopt and Delete.
