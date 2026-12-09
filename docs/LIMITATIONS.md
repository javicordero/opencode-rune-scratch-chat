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
of `%LOCALAPPDATA%\Scratch Chat` applies to every chat under it. Because `%LOCALAPPDATA%` lives under
your user profile, a file at the profile or `$HOME` level reaches them too.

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
the palette command or `Ctrl+Alt+N`) instead, or use **Adopt** on a session that already lives in
the root: it gets a fresh subfolder and keeps its history.

## 4. Deleting a conversation is best effort

**What happens.** If a conversation ran shell commands, the server keeps its folder locked until the
server process ends. The plugin deletes the session, unloads the location and tries again; when the
folder is still locked it says so, keeps the folder and records it.

**Why.** A loaded location holds a file lock for the life of the server; deleting the session is not
enough to release it.

**What you can do.** Restart the app (close and reopen OpenCode Rune) and delete the chat again, or
remove the folder in Explorer. The plugin does not retry by itself: it keeps no background work.

## 5. A conversion keeps the source and can leave the agent behind

**What happens.** **Convert to Project** copies the folder, initialises a repository in the copy and
moves the session. Nothing is deleted. If the agent had switched to another directory with a stored
`cd`, its working directory can stay on the old path until the next message, because the move is a
session-level change.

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

## 7. Windows first

**What happens.** Paths, reserved names, quoting and `robocopy` are written and tested for Windows.
The code avoids crashing elsewhere, but nothing on macOS or Linux is verified, and the file layer
shells out to `cmd.exe`.

**Why.** The host is Windows-first here and so is every check done so far.

**What you can do.** Use it on Windows. On another platform, expect it not to work.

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
the folder refuses it, the folder and its draft are created anyway and a non-blocking notice says the
project has no repository.

**Why.** The folder is what the user asked for, and a repository can be added later by hand; rolling
the folder back would lose the name and the open draft for a reason outside the project itself.
