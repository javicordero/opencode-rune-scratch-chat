# Changelog

All notable changes to this plugin. The format follows [Keep a Changelog](https://keepachangelog.com/);
versions follow `plugin.toml`.

## [0.1.0] - 2026-12-08

First version in the repository. Not published; the project has no remote.

### Added

- The sidebar block: a `Scratch Chats` header drawn like the native section heads, the two action
  rows (`prompt`, `grid-plus`), and the root's conversations newest-first in a list capped at 240pt
  with its own scroll; a row opens that tab, and `PLACEMENT` in `src/section.js` is the single line
  that decides where the block registers.
- Copy: a dialog is its title, its fields and its primary button - no subtitle restating them; errors
  and validation keep their lines, and `draft` does not appear in the UI or in the user-facing docs.

- One-click scratch chat: a folder named `<YYYY-MM-DD>-<slug>` under a single root with one `.git`,
  opened as a new chat. No dialog, and nothing is written until the first message is sent.
- Workspace root at `%LOCALAPPDATA%\Scratch Chat` (changeable in the settings page), created with its
  repository on first use. Nothing else is written at the root.
- The root's project renamed to "Scratch Chats" once, remembered so a later user rename is kept.
- Scratch Chats sidebar section: the conversations inside the root, each opening its tab; closing a
  tab does not remove the row.
- Start New Project: name and location; one folder under an existing parent and `git init` every
  time. An init that fails no longer rolls the folder back: the project and its chat open, and a
  non-blocking notice says it has no repository. The default parent
  (`%LOCALAPPDATA%\Scratch Chat Projects`) is created when it is missing; when it cannot be, the
  dialog still reports `path.notWritable`.
- Convert to Project: copy, `git init`, one session move (`{directory}` payload, as the server's
  `session.move` expects); the source folder is kept. An existing target is reported as
  `target.exists`, and copy or move failures show at dialog level without painting the name field.
- Adopt: moves a session born in the root into a subfolder of its own, keeping its id and history.
- Settings page: root path with Reveal and Change, show-row-actions switch, current shortcut.
- `New scratch session` bound to `Ctrl+Alt+N`, as the first of two sidebar rows; the second,
  `New project`, opens the start-project dialog. Both copy the native rows' 28pt metrics, 13pt/440
  label, 16pt icon and hover/focus inks, and the section cancels the host's 10pt top margin so the
  seam above them is the native 3pt.
- Install and uninstall scripts for Windows PowerShell 5.1, and the docs set
  (`ARCH`, `FINDINGS`, `INSTALL`, `LIMITATIONS`).
