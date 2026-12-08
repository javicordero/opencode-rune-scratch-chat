# Changelog

All notable changes to this plugin. The format follows [Keep a Changelog](https://keepachangelog.com/);
versions follow `plugin.toml`.

## [0.1.0] - 2026-12-08

First version in the repository. Not published; the project has no remote.

### Added

- One-click scratch chat: a folder named `<YYYY-MM-DD>-<slug>` under a single root with one `.git`,
  opened as a draft. No dialog, no session until the draft is sent.
- Workspace root at `%LOCALAPPDATA%\Scratch Chat` (changeable in the settings page), created with its
  repository on first use. Nothing else is written at the root.
- The root's project renamed to "Scratch Chats" once, remembered so a later user rename is kept.
- Scratch Chats sidebar section: rows for the sessions inside the root, with open, reveal, convert,
  adopt and delete.
- Start New Project: name, location and Git switch; one folder under an existing parent, optional
  `git init`, rollback of the new folder when the init fails. The default parent
  (`%LOCALAPPDATA%\Scratch Chat Projects`) is created when it is missing; when it cannot be, the
  dialog still reports `path.notWritable`.
- Convert to Project: copy, `git init`, one session move (`{directory}` payload, as the server's
  `session.move` expects); the source folder is kept. An existing target is reported as
  `target.exists`, and copy or move failures show at dialog level without painting the name field.
- Adopt: moves a session born in the root into a subfolder of its own, keeping its id and history.
- Settings page: root path with Reveal and Change, Git default for new projects, show-row-actions
  switch, current shortcut.
- `New Scratch Chat` bound to `Ctrl+Alt+N`.
- Install and uninstall scripts for Windows PowerShell 5.1, and the docs set
  (`ARCH`, `FINDINGS`, `INSTALL`, `LIMITATIONS`).
