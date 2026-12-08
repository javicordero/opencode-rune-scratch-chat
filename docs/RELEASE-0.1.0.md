# Scratch Chat 0.1.0

Release notes for the first version in the repository. **Not published**: no remote, no tag, no
release page; this file records the artifact and what was checked.

## What it is

A native plugin for OpenCode Rune that makes "start a scratch conversation" one click. Each scratch
chat gets a folder of its own inside a single workspace root with one `.git`: the app shows one
project ("Scratch Chats") while conversations stay in separate directories. Companion commands start
a real project or promote a scratch chat into one.

## Requirements

- OpenCode Rune with plugin contract 1.15 or newer (`contract = "1.15"`).
- Windows: the filesystem layer shells out to `cmd.exe` and `robocopy`. `git` must be on `PATH`
  (root repository, conversion target, and a new project's repository when the switch is on).

## Install from the zip

`dist/scratch-chat-0.1.0.zip` holds exactly what gets installed: `plugin.toml`, `init.js`, `src\`,
`locales\`, `LICENSE`, `README.md`. Extract it and run `scripts\install.ps1 -Source <folder>` (or
copy `plugin.toml`, `init.js`, `src\`, `locales\` into `%APPDATA%\rune-opencode\plugins\scratch-chat`).

On first load Rune shows a trust prompt (a plugin can read and change files, run programs, reach the
network); choose **Enable**. Consent is keyed to the SHA-256 of the installed files, so editing any asks again; restart Rune if it was running.

## First use

- **Ctrl+Alt+N** (or the `+` in the sidebar header, or the palette) creates a folder under the root
  and opens a draft; nothing is sent until you send it.
- **Start New Project**: name, existing parent folder, Git switch.
- **Convert to Project**: copies a chat to its own folder, runs `git init`, moves the session.
- **Adopt**: a session born in the root gets its own subfolder, keeping id and history.
- **Settings**: root path (Show, Change), Git default, row-actions switch, shortcut.

## Changes

See [CHANGELOG.md](../CHANGELOG.md), entry `[0.1.0] - 2026-12-08`.

## Known limitations

The full list is in [LIMITATIONS.md](LIMITATIONS.md). In short:

- The default root is `%LOCALAPPDATA%\Scratch Chat`; the settings page can change it.
- **Start New Project** needs an existing parent folder; it creates one folder inside it.
- Organizational separation, not a sandbox: one root is one git worktree, and the file and shell
  tools reach everything inside it.

## Verification status

- 33 pure Node tests (`node --test test/*.test.js`): 33 pass, 0 fail.
- 15/15 headless checks (`scripts/validate.ps1` Phase A: index, four commands, three slots), also
  run against the extracted `dist` archive.
- 33/33 checks against an isolated server (`scripts/validate.ps1 -WithServer`), on a private port
  and database under the temp folder.

No windowed evidence for **Convert to Project** or the sidebar: the harness drives neither the
palette nor the sidebar rows, so only headless registration and the HTTP contract were checked.
