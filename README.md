# Scratch Chat

Scratch Chat is a native plugin for OpenCode Rune that turns "start a scratch conversation" into one
click. Every scratch chat gets its own folder inside a single workspace root that holds one `.git`,
so the app sees one project ("Scratch Chats") while each conversation works in a directory of its
own. A second command promotes a conversation into a real project folder, and a third starts a real
project anywhere.

## Requirements

- OpenCode Rune with the plugin contract 1.15 or newer (`contract = "1.15"` in `plugin.toml`).
- Windows. The filesystem layer shells out to `cmd.exe` and `robocopy`; other platforms are not
  tested and not supported.
- `git` on `PATH`. It creates the root repository, the target of a conversion, and, when the Git
  switch is on, the repository of a new project.

## Install

`docs/INSTALL.md` has the dev loop (`--plugin-dir`, no install), the per-user install with
`scripts/install.ps1`, the uninstall with `scripts/uninstall.ps1`, what the trust prompt does and how
to verify the plugin loaded.

## What you get

- **New scratch session** (palette, the first row under the native sidebar actions, or
  `Ctrl+Alt+N`): creates a folder under the root, named `<YYYY-MM-DD>-<slug>`, and opens a draft
  session in it. No dialog.
- **Scratch Chats section**: the sessions whose folder lives under the root, with a row menu to open,
  reveal the folder, convert, adopt (see below) or delete.
- **New project** (the second row there, the Home card or the palette): a dialog with a name and a
  location; creates exactly one folder under an existing parent, runs `git init` in it and opens a
  draft there. A failed init is reported, not rolled back.
- **Convert to Project**: copies a scratch chat into a folder of its own, runs `git init` there and
  moves the session into it. The id and the history stay; the original folder is never deleted.
- **Adopt**: a session that was born in the root itself (for example through the native `+`) gets a
  subfolder of its own without losing its history.
- **Settings page**: the root path with Show and Change, a "show row actions" switch, and the
  current shortcut.

## How it lays out your files

```text
%LOCALAPPDATA%\Scratch Chat\            <- the workspace root (changeable in the settings page)
  .git\                                 <- created once, no commits, no remote
  2026-12-08-my-chat\                   <- one conversation
  2026-12-08-chat-2\
  2026-12-09-another\                   <- one working directory per conversation
```

- The folder name is `<YYYY-MM-DD>-<slug>`: the date in local time and a slug of the first prompt
  (or of the title), with `-2`, `-3` and so on when the name is taken.
- The plugin writes **only** `.git` and conversation folders at the root: no `AGENTS.md`, no
  `.gitignore`, no marker file. It never deletes or moves anything that is not a conversation folder
  inside the root, and never the root itself.
- The root is created on first use (`ensureRoot`), together with its repository. If `git` is missing,
  the creation fails with `git.missing` and nothing else is written.

## The trust boundary (read this)

**Scratch Chat is an organizational separation of folders, not a security sandbox.** One root means
one git worktree: tools resolve relative paths from the conversation folder, but nothing stops an
agent from reading or writing elsewhere inside the root, and an `AGENTS.md` at the root would reach
every chat. The full list of limits is in [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## Deleting a conversation

Delete is in the row menu and asks for confirmation. The plugin deletes the session, asks the server
to unload the location and then removes the folder. If the conversation ran shell commands, the server
holds a file lock on its folder for the life of the server process, so the removal is best effort: the
plugin reports `delete.locked`, leaves the folder in place and records it for a retry. The folder
is freed after the server restarts (close and reopen the app, then delete again); the plugin does not
retry on its own, because it does not poll.

## Keyboard shortcut

`Ctrl+Alt+N` opens a new scratch chat. The binding is shown in the plugin's settings page and can be
changed in **Settings > Shortcuts**. If the combination is taken by the system or another app, nothing
breaks: bind a different one, or use the palette command.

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

## Screenshots

Start New Project: name and an existing parent folder.

![Start New Project dialog](docs/screenshots/02-start-project.png)

The same dialog when the chosen parent is rejected.

![Start New Project rejection state](docs/screenshots/03-start-project-error.png)

The two rows above the session list, and the "Scratch Chats" group below them.

![Sidebar rows, light theme](docs/screenshots/11-menu-light.png)

![Sidebar rows, dark theme](docs/screenshots/11-menu-dark.png)

## License

MIT, see `LICENSE`. Not published anywhere; this repository has no remote.
