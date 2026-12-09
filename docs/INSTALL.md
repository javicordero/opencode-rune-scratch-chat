# Installing Scratch Chat

Three routes, in order of risk: a dev loop that installs nothing, a per-user install, and an
uninstall. All of them are per user; none needs administrator rights. The scripts are plain Windows
PowerShell and run on 5.1 as well as on PowerShell 7.

## 1. Dev loop: no install, no trust prompt

Point the app at the folder. Nothing is copied, nothing is added to `%APPDATA%`.

```powershell
$repo = "C:\Users\you\Desktop\opencode-rune-plugins\scratch-chat"
& "$env:LOCALAPPDATA\Programs\OpenCode Rune\opencode-desktop.exe" `
  --plugin-dir "$repo" --plugin-hot
```

- `--plugin-dir` loads the folder as it is on disk: no build step, no copy.
- `--plugin-hot` reloads it when a file changes.
- A plugin passed on the command line is not an installed plugin, so the install and approval path
  below (and its prompt) is not involved. Drop `--plugin-hot` when you no longer want reloads.

Headless check of what the plugin registers, without a window and without writing anything:

```powershell
$env:RUNE_DIRS_ROOT = "$env:TEMP\opencode\snap-$PID"
& "$env:LOCALAPPDATA\Programs\OpenCode Rune\opencode-desktop.exe" `
  --plugin-dir "$repo" --plugin-index --snap "$env:TEMP\opencode\snap.png" 2>&1 |
  Select-String "plugin index:"
```

Dialogs are not listed in the index; open them in a windowed run. Never use a windowed
`RUNE_DIRS_ROOT` run: a release build starts no sidecar and would talk to your own server.

## 2. Per-user install

```powershell
powershell -NoProfile -File scripts\install.ps1
```

That copies `plugin.toml`, `init.js`, `src\` and `locales\` into
`%APPDATA%\rune-opencode\plugins\scratch-chat\`. Nothing else is copied: no `docs\`, `scripts\`,
`test\` or `types\`.

Options:

| Option | Default | Meaning |
|---|---|---|
| `-Source <path>` | the repository root (the parent of `scripts\`) | where to copy from |
| `-Data <path>` | `%APPDATA%\rune-opencode` | Rune's data folder; the plugin goes to `<Data>\plugins\scratch-chat` |
| `-Force` | off | replace an existing install: the destination folder is removed and copied again |

```powershell
# A different data folder, replacing an earlier copy
powershell -NoProfile -File scripts\install.ps1 -Source . -Data "$env:TEMP\rune-data" -Force
```

The script checks that `plugin.toml` and `init.js` exist in the source before it copies anything, and
exits with status 1 and a message when they do not, or when the destination exists and `-Force` is
absent. It is idempotent with `-Force`. Run it with `-File` as above: a script that is dot-sourced
inside a block cannot pass its exit code back to the caller, so the message is all you would see.

### The trust prompt

The first time Rune loads an installed plugin it has not approved, it asks. The card reads
**Enable plugin "Scratch Chat"?**, with the warning that a plugin "can read and change your files, run
programs and reach the network. Only enable plugins you trust", and two buttons, **Not now** and
**Enable**.

- Consent is stored per plugin id and per file content: the app keeps a SHA-256 of the plugin's files
  next to the approval. Editing any copied file changes that hash, and the app asks again.
- **Not now** leaves the plugin installed but off. You can enable it later in
  **Settings > Extensions > Plugins**.
- To stop being asked, approve once. To stop the plugin loading altogether, turn it off (or remove it)
  in **Settings > Extensions > Plugins**; the app keeps an enabled flag per plugin there.
- Reinstalling with `-Force` rewrites the files, so expect the prompt once more.

The old `plugins-override` config location exists to *replace* a built-in plugin by id. Scratch Chat
adds its own id, so it does not use it, and nothing needs to be written to `opencode.json`.

What the approval means, and what it does not, is in [LIMITATIONS.md](LIMITATIONS.md): it lets the
plugin run, it does not confine the agent to a folder.

## 3. Uninstall

```powershell
powershell -NoProfile -File scripts\uninstall.ps1
```

| Option | Default | Meaning |
|---|---|---|
| `-Data <path>` | `%APPDATA%\rune-opencode` | where the plugin was installed |
| `-KeepData` | off | keep `<Data>\plugin-data\scratch-chat` (the plugin's settings and bookkeeping) |
| `-RemoveWorkspaces` | off | also delete `%LOCALAPPDATA%\Scratch Chat`; asks for confirmation first |

Without `-KeepData` the plugin's data folder is removed too. The workspace root with your conversations
(`%LOCALAPPDATA%\Scratch Chat`) is **never** touched unless you pass `-RemoveWorkspaces`, and that
deletes every conversation folder under it after you type `DELETE` at the prompt.

## Verify it loaded

1. **Settings > Extensions > Plugins**: "Scratch Chat" is listed, enabled, with no error.
2. **Command palette**: *New scratch session*, *New project*, *Convert to Project* and *Scratch Chat
   Settings* are there, under the *Scratch Chats* group.
3. **Sidebar rows**: *New scratch session* and *New project*, right under Home, Search sessions and
   New session.
4. **Sidebar section**: "Scratch Chats", with an empty state until the first chat is sent.
5. **Settings page** (*Scratch Chat Settings*): shows the root path and the shortcut.

## Troubleshooting

| Symptom | Likely cause | What to do |
|---|---|---|
| The plugin is not listed | the folder is one level too deep or too shallow, or the app was already running | check that `%APPDATA%\rune-opencode\plugins\scratch-chat\plugin.toml` exists, restart Rune, then look in Settings > Extensions > Plugins |
| The trust prompt returns every start | a file changed after the approval (any edit changes the hash), or two copies of the plugin exist | approve again; keep one copy at one path; reinstall with `-Force` and do not edit the installed files |
| The prompt was dismissed with "Not now" and nothing works | the plugin is installed but disabled | enable it in Settings > Extensions > Plugins |
| `Ctrl+Alt+N` does nothing | the combination is taken by Windows or another app, or the window is not focused | rebind it in Settings > Shortcuts; the palette command keeps working |
| Deleting a chat says the folder is locked and it stays | the conversation ran shell commands, so the server holds a lock on it until it exits | restart Rune and delete again, or remove the folder in Explorer; see [LIMITATIONS.md](LIMITATIONS.md) item 4 |
| New scratch session does nothing, or the root has no repository | `git` is not on `PATH` | install git, make sure it resolves in a new terminal, restart Rune |
| The root cannot be created | `%LOCALAPPDATA%` is not writable | change the root in the plugin's settings page to a folder you own |
