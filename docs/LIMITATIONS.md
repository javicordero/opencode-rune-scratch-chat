# Known limitations

Scratch Chat is an organizational separation of folders, not a security sandbox. These are the limits
that follow from that, in the order they are likely to matter. Each one says what happens, why, and
what you can do about it.

## 1. It is not a sandbox

**What happens.** All conversations share a single git repository. The root is the server's project
boundary, not the chat's folder: `read`, `edit` and `write` and the shell can read and write any path
inside the repository without asking. With the default agent, which allows everything, they can also
reach outside it.

**Why.** The server resolves the project from the nearest `.git` upward and treats every file inside
that worktree as internal, so a path that stays inside the repository never triggers a permission
prompt.

**What you can do.** Treat a scratch chat as an organizing device, not a containment device: keep
secrets out of the root, and use the host's permission settings (or a project without a shared root)
when you need actual isolation. A nested `.git` per conversation would give you a real boundary and
would also split the group, which is the opposite of what this plugin is for.

## 2. `AGENTS.md` and `opencode.json` at the root reach every conversation

**What happens.** Instructions and configuration are discovered by walking upward. A file at the root
of the Scratch Chat folder applies to every chat under it: `%LOCALAPPDATA%\Scratch Chat` on Windows,
`~/Library/Application Support/Scratch Chat` on macOS, and `$XDG_DATA_HOME/Scratch Chat` (or
`~/.local/share/Scratch Chat` when it is unset) on Linux. Because all of those live under your user
profile, a file at the profile or `$HOME` level reaches them too.

**Why.** The host walks ancestors up to the git root (or to the home directory when the chat sits
under home), and it walks to the filesystem root looking for `opencode.json`.

**What you can do.** Put shared instructions at the root deliberately, knowing they reach every chat.
The plugin itself never writes anything at the root except `.git`, so anything you find there is
yours; delete it if it was not intended.

## 3. The native new-session button opens in the root

**What happens.** The host's own `+` and `Ctrl+N` create a session in the root folder, not in a
subfolder, so two such sessions share a working directory.

**Why.** The host owns that button; a plugin cannot rebind it to a different directory.

**What you can do.** Use **New scratch session** (the first row under the native sidebar actions,
the palette command or `Ctrl+Alt+Shift+N`) instead. A conversation already born in the root can be
promoted with **Convert to Project**, which moves it into a folder of its own and keeps its history.

## 4. Deleting a conversation is best effort

**What happens.** If a conversation ran shell commands, the server keeps its folder locked until the
server process ends. Deleting the session does not release the folder, so it can stay on disk.

**Why.** A loaded location holds a file lock for the life of the server; deleting the session is not
enough to release it.

**What you can do.** Restart the app (close and reopen OpenCode Rune) and remove the folder, or
remove it in Explorer on Windows (your file manager elsewhere). The plugin does not retry by itself:
it keeps no background work.

## 5. A conversion keeps the source and can leave the agent behind

**What happens.** **Convert to Project** copies a chat folder (or moves a conversation that sits at
the root) into a project folder, initialises a repository there and moves the session. Nothing is
deleted. If the agent had switched to another directory with a stored `cd`, its working directory
can stay on the old path until the next message, because the move is a session-level change.

**Why.** The plugin never deletes user files as part of a conversion, and the shell's own directory is
the agent's state, not the session's.

**What you can do.** Check the new folder (`Convert to Project` shows the destination before it runs),
delete the old one by hand when you are sure, and send one message after converting to put the agent
back in the session directory.

## 6. There is no optional confinement

**What happens.** There is no "confine to chat" setting. Adding one that only denies the shell would
not be a real guarantee (the file tools would still reach the whole worktree) and would remove most of
what makes the plugin useful.

**Why.** A boundary the host does not enforce can be documented but not promised.

**What you can do.** Use the host's own permission settings per session or per project when you need
to restrict something; do not rely on this plugin for it.

## 7. Windows is verified; macOS and Linux are declared but unvalidated

**What happens.** `plugin.toml` declares `os = ["windows", "macos", "linux"]` (contract 1.15), so a
macOS or Linux host now loads the plugin instead of refusing it. Only Windows has been verified
live: the POSIX twin tests of the file layer are skipped on Windows, and the plugin has never been
loaded by OpenCode Rune on macOS or Linux. Treat those two platforms as untested.

**Why.** The code is split by platform, but the host here is Windows and every live check was done
there. The file layer runs `cmd.exe`/`robocopy` on Windows and `sh` (`test`, `ls`, `mkdir`, `rm`,
`cp`) on POSIX; Rune's plugin runtime exposes no Node `fs`/`path` or `process`, so `fs/promises` is
not an option. The platform reaches the plugin from the host's App service (`App.Platform`),
injected in `init.js`. The path helpers keep per-platform rules (absolute `/…` on POSIX, `C:\` and
UNC on Windows) and `parentPath` keeps the leading `/` on POSIX. Windows reserved names are
rejected on every OS on purpose: a folder created on one OS can be opened on Windows. On macOS,
path comparison is exact (case-sensitive, no Unicode normalisation), a deliberate decision that
diverges from V2 and is documented in `src/paths.js`; see §17.

**Deleting and copying.** `removeTree` refuses a whole volume root on both families: a drive or UNC
share on Windows (`C:\`, `\\server\share`) and `/` on POSIX. `copyTree` never overwrites: the
destination must be missing or an empty directory. On Windows `robocopy` is the main path, with
`xcopy` only as a fallback when robocopy cannot start at all.

**Installing and validating.** The install scripts are `scripts/install.ps1` on Windows and
`scripts/install.sh` on POSIX. There is no `validate.sh` yet: the headless harness exists only as
`scripts/validate.ps1`, so a POSIX host has no equivalent automated check.

**What you can do.** Use it on Windows. On macOS or Linux, expect rough edges: install with
`scripts/install.sh`, keep real work out of the chats until you have tested the flows yourself, and
report what breaks. A live run on the platform is the missing validation.

## 8. The group only looks grouped when you group by project

**What happens.** If the sidebar is grouped by status or by server, the Scratch Chats sessions appear
under those headings like any other session. The plugin's two action rows are always there, but the
project grouping is a host setting.

**Why.** The host groups by whatever the user picked, and the plugin cannot change that setting.

**What you can do.** Choose **Project** in the sidebar's grouping menu if you want the renamed
"Scratch Chats" project to be one group.

## 9. The sidebar rows borrow the native row look, not its exact focus ring

**What happens.** The two rows sit in the plugin's `sidebar.section` slot, below **New session**. They
copy the native rows' height, padding, radius, 13pt/440 label, 16pt icon, `text-faint` ink that goes
to full text on hover or focus, and their hover and press fills; their keyboard ring is the host's
default 2pt ring outside the row, where the native rows draw it inside their edge.

**Why.** The contract offers no navigation-entry slot and no per-node ring choice, so this is the
closest the host lets a plugin get; the outline reads the same in light and dark themes.

**Spacing.** The host wraps every section slot in a column with a 10pt top margin
(`apps/desktop/src/shell/view/sidebar.rs:363`), while the native rows keep 3pt between them
(`sidebar.rs:359`). The section cancels the difference with `mt: -7`, so the seam above the first
row is 3pt: measured at 1280x820, the native rows end at y=166 and the two plugin rows sit at y=169
and y=200, 28pt tall, 226pt wide, with the label at x=43 and 186pt of room.

**Narrow windows.** At 700x800 the host starts with the sidebar collapsed to its 8pt rail and draws
no toggle in the titlebar, so the rows are not on screen there at all; when the sidebar is open the
rows are `w: full` with `minW: 0` and a truncating label, so they shorten instead of overflowing.

## 10. A project always gets a repository, and a failed `git init` does not block it

**What happens.** **New project** runs `git init` in the new folder every time; if Git is missing or
the folder refuses it, the folder and its chat are created anyway and a non-blocking notice says the
project has no repository.

**Why.** The folder is what the user asked for, and a repository can be added later by hand; rolling
the folder back would lose the name and the open chat for a reason outside the project itself.

## 11. `Ctrl+Alt+<letter>` can type a letter instead of running the command

**What happens.** With a text field focused (the chat composer, a dialog's name field), a chord such as
`Ctrl+Alt+C` may arrive as typed text (`c`) instead of running the command bound to it.

**Why.** On Windows `Ctrl+Alt` is what AltGr sends, so the focused editor takes the key as text before
the window-wide shortcut does (`features/terminal-surface/src/input.rs:74-75`,
`apps/desktop/src/surfaces/browser/prompts/keys.rs:69`).

**What you can do.** The defaults avoid that shape: no bind uses `Ctrl+Alt+<letter>` without Shift (New is
`Ctrl+Alt+Shift+N`, Project `Ctrl+Alt+Shift+M`, Convert `Ctrl+Shift+C`). If you
rebind a command to an Alt chord yourself, leave the field (Escape or Tab) before pressing it, or use
the palette command.



## 12. The Convert pill is the host's capsule, not a block

**What happens.** Above an open conversation, Convert is a small capsule in the row above the
composer (`AddComposerPill`), not a large block under the input. Its visible label is short
("Convert"); the full sentence ("Convert to Project…") is its accessible title.

**Why.** The host draws the capsule and owns its size and placement; the plugin only fills the label,
the icon, the title and the click handler. The contract publishes no composer slot for an open
conversation where a plugin could draw its own block (`new-session.composer.after` belongs to the
new-session screen).

**What you can do.** Use the capsule, the ≡ menu item or the palette command; all three open the same
dialog.

## 13. A horizontal layout has no sidebar

**What happens.** When the window lays out horizontally, the sidebar does not exist, so the two rows
("New scratch session", "New project") are not on screen. The actions remain in the ≡ menu and in the
palette, with their shortcuts.

**Why.** The sidebar is a host surface tied to the vertical layout, and the plugin's section lives
inside it.

**What you can do.** Use the ≡ menu or the shortcuts.

## 14. Multi-window: the menu contract belongs to one window

**What happens.** The ≡ menu items act on the window that last provided `scratch-chat.actions`. With
several windows open, the last provider wins; when that window closes the contract is withdrawn and
the menu items do nothing (Convert shows disabled).

**Why.** The app half runs once per process (`app.js`) while the actions live in each window half, and
`Contracts.Provide` is per window.

**What you can do.** Keep one window open, or refocus the window you mean and reopen the menu.

## 15. The ≡ menu's app items exist only on macOS

**What happens.** On Windows and Linux the ≡ popup draws only File…Help, so "New scratch session",
"New project" and "Convert to Project" appear under File (Archivo) instead of an app menu; on macOS
they are in the app menu.

**Why.** The app menu is macOS's alone (`apps/desktop/src/shell/menus/app_menu.rs`); the plugin
registers under `menu: "app"` on macOS and `menu: "file"` elsewhere.

**What you can do.** Nothing to fix: use the palette or the shortcuts on Windows and Linux.

## 16. `joinPath` does not validate

**What happens.** `joinPath` trims one side's separators and joins with the platform separator. It
does not reject `..`, absolute leaves, empty segments or illegal characters. Two edges follow: an
empty leaf returns the base without its trailing separator (`joinPath("C:\\", "")` is `"C:"`), and a
caller that forgets to validate can build a path outside its root.

**Why.** It is the pure string helper the flows share; validation is a separate, explicit step
(`validateName`, `validateDirectory`, `isInsideRoot`) so the reason for a refusal stays a `Result`
code.

**What you can do.** Nothing at the UI: every caller validates first. Code that adds a call site
owns that check.

## 17. Extended-length, device, alias and Unicode path forms are not modelled

**What happens.** `validateDirectory` accepts drive and UNC paths. Extended-length paths (`\\?\`)
and device paths (`\\.\`) are not modelled: the leading `?`/`.` becomes an ordinary segment, so a
comparison against the root or against the directory the server reports can disagree. Windows
filename aliases are not modelled either: 8.3 short names, a dot or space in the middle of a name,
and Unicode normalisation differences all name the same folder to Windows but compare as different
strings in `samePath`.

**Why.** Windows tooling normally reports paths without these forms, and the checks cover what Rune
covered; folding the filesystem's alias rules is a project of its own.

**What you can do.** Avoid `\\?\`/`\\.\` in the settings page, and prefer one spelling of a folder.
The free-name probe (`exists`) still catches the collision that matters when a folder is created.

**macOS compares exactly.** The rules on macOS compare paths case-sensitively and without Unicode
normalisation, although APFS is usually case-insensitive and stores names in NFC. Two spellings of
the same folder can therefore compare as different, and a root check may not recognise its own
folder written another way. This is deliberate and documented in `src/paths.js`; it diverges from
V2, which folds case on Darwin. The direction is safe - two distinct folders are never conflated -
but it can miss a match.

## 18. `workspaceName` caps at `-999`, and the free-name loop stops at 50 attempts

**What happens.** `workspaceName` tries `-2` … `-999` and, if every candidate is taken, returns
`<base>-999` - a name that already exists. The scratch flow probes the disk per candidate and gives
up after 50 attempts with `name.exists`, so in practice it never reaches the cap; the pure function
alone does not promise uniqueness.

**Why.** A bounded loop keeps the helper total and free of I/O; the disk is the only authority on a
free name, so the flow owns the retry.

**What you can do.** Normally nothing: 50 same-day chats with the same first prompt is where the
error appears, and the next message changes the slug.

## 19. With side tabs the titlebar items also land at the foot of the sidebar

**What happens.** The two titlebar items ("New chat" and "New project") sit at the titlebar's end,
right after the host's `+`, in a horizontal layout. With the sidebar layout (tabs on the side) the
host draws them at the foot of the sidebar instead, repeating the two action rows. They are hidden
by default: `showTitlebarActions` is off, so the vertical layout stays clean. Turning it on
(Settings > Show actions in the titlebar) shows the pills in both placements: horizontal
after the `+`, vertical at the sidebar's foot with the duplicate.

**Why.** Hiding them only in the vertical layout is not possible with the supported API, so the
switch is a manual override instead. The host gives the plugin no way to know or react to the
placement: there is no slot cleanup (`SlotSpec` is only `{id, at, order, render}`, d.ts:7874-7883;
the only dispose is `ctx.Disposing` at the half level), a layout change does not bump the plugins
epoch (slots.rs:555-562, redraw.rs:51-56), and `show` receives no placement information
(slots.rs:568).

**What you can do.** Leave the switch off (the default) to keep the sidebar clean; turn it on if you
want the titlebar shortcuts in the horizontal layout and accept the duplicate in vertical. The ≡
menu and the palette carry both actions as well.

## 20. The sidebar shortcut chip shows only on hover, never on keyboard focus, and is dimmer than the native keycap

**What happens.** The two sidebar rows mount their shortcut chip only while the pointer is over the
row. At rest there is no chip node and the label keeps the full row (186 pt in the measured
sidebar); while hovered, the chip takes 138.52 pt and the label truncates, and leaving the row
unmounts it and restores the label. There is no per-row focus event, so keyboard focus does not show
the chip as it does on the native rows. The chip's keycap also uses the plugin tone (`Tone::Row`),
dimmer than the native rows' (`Tone::Selected`), and that tone cannot be configured.

**Why.** The contract has no overlay, no per-row focus event and no readable hover state: the plugin
tracks the hover with its own signal and re-renders, and the host picks the tone of plugin nodes.

**What you can do.** Nothing at the UI: a shorter chord in Settings › Shortcuts narrows the chip,
and the titlebar items carry the same shortcut in their accessible name.

