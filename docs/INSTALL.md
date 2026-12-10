# Installing Scratch Chat

Scratch Chat is a per-user plugin: nothing needs administrator rights, and every route below
installs for the current Windows user only. There are three ways to run it - a development loop
that installs nothing, a per-user install with `install.ps1`, and a manual copy - followed by the
trust prompt, reload, verification, uninstall and troubleshooting.

## Requirements

- **OpenCode Rune** with plugin contract **1.15** or newer (`plugin.toml` declares
  `contract = "1.15"`; a newer 1.x host runs it).
- **Windows.** The plugin's file layer uses `cmd.exe` and `robocopy`; other platforms are not
  tested and not supported.
- **Git** on `PATH`: the plugin creates the scratch root's repository and the repository of a
  new or converted project.
- **PowerShell 5.1** or newer for the scripts in `scripts\` (they also run on PowerShell 7).
- No administrator rights: the install goes under your own `%APPDATA%`.

## 1. Development loop: no install

For working on the plugin itself. Point the app at the folder: nothing is copied, nothing is added
to `%APPDATA%`, and the trust prompt does not apply.

```powershell
$repo = "C:\Users\you\Desktop\opencode-rune-plugins\scratch-chat"
& "$env:LOCALAPPDATA\Programs\OpenCode Rune\opencode-desktop.exe" `
  --plugin-dir "$repo" --plugin-hot
```

- `--plugin-dir` loads the folder as it is on disk: no build step, no copy. It accepts one plugin
  folder (the one with `plugin.toml`) or a folder of them.
- `--plugin-hot` watches the loaded plugin folders and reloads them when a file changes. Drop it
  when you no longer want reloads.
- A plugin passed on the command line is not an installed plugin, so it runs without asking.

Headless check of what the plugin registers, without a window and without writing to your profile:

```powershell
$env:RUNE_DIRS_ROOT = "$env:TEMP\opencode\snap-$PID"
& "$env:LOCALAPPDATA\Programs\OpenCode Rune\opencode-desktop.exe" `
  --plugin-dir "$repo" --plugin-index --snap "$env:TEMP\opencode\snap.png" 2>&1 |
  Select-String "plugin index:"
```

Dialogs are not listed in the index; open them in a windowed run. Never use a windowed
`RUNE_DIRS_ROOT` run: a release build starts no sidecar and would talk to your own server.

## 2. Install with `install.ps1`

From a clone of the repository:

```powershell
powershell -NoProfile -File scripts\install.ps1
```

From an unpacked zip, keep the script in the clone and point `-Source` at the extracted folder:

```powershell
Expand-Archive -LiteralPath dist\scratch-chat-0.1.0.zip -DestinationPath "$env:TEMP\scratch-chat"
powershell -NoProfile -File scripts\install.ps1 -Source "$env:TEMP\scratch-chat"
```

The archive must contain everything `plugin.toml` names (`init.js`, `app.js`), plus `src\` and
`locales\`; the script stops before copying anything when a file the manifest names is missing,
and warns when `src\` or `locales\` is absent.

It installs into `<Data>\plugins\<id>`, where `<id>` is read from `plugin.toml` (here
`scratch-chat`) and `<Data>` defaults to `%APPDATA%\rune-opencode`. It copies only what the app
loads at runtime:

- `plugin.toml`, the root `.js` files (`init.js`, `app.js` and any local module),
- `src\`, `locales\` and, when present, `icons\`,
- `README.md` and `README.es.md` when present.

Nothing else is copied: no `docs\`, `scripts\`, `test\`, `types\` or `dist\`.

Options:

| Option | Default | Meaning |
|---|---|---|
| `-Source <path>` | the repository root (the parent of `scripts\`) | where to copy from |
| `-Data <path>` | `%APPDATA%\rune-opencode` | Rune's data folder; the plugin goes to `<Data>\plugins\<id>` |
| `-Force` | off | update an existing install in place (see below) |
| `-WhatIf` | off | print what would be copied or removed, and change nothing |

```powershell
# A different data folder, previewing an update of an earlier copy
powershell -NoProfile -File scripts\install.ps1 -Source . -Data "$env:TEMP\rune-data" -Force -WhatIf
```

Rune's default profile folder is `%APPDATA%\rune-opencode` (the dev profile keeps this
name). Stable and beta builds keep their own (`rune-opencode.stable`, `rune-opencode.beta`):
pass `-Data` for those.

### Updating an existing install

Without `-Force` the script refuses to touch an existing folder and exits with status 1. With
`-Force` it updates in place: it copies the new files over the old ones and removes files that are
no longer part of the plugin. Only `<Data>\plugins\<id>` is refreshed - your settings (the app's
database, and Rune's per-plugin folder `<Data>\plugin-data\<id>`) and your conversations
(`%LOCALAPPDATA%\Scratch Chat`) are never touched.

The script also refuses an id that the host would reject, a destination that already holds a
different plugin id, and any path outside the plugin folder. Run it with `-File` as above so its
exit status reaches the caller: 0 means success (or a completed `-WhatIf` preview), 1 means it
stopped and the message says why; nothing is copied before the checks pass.

## 3. Manual copy

Installing by hand is the same payload in the same place:

1. Create `%APPDATA%\rune-opencode\plugins\scratch-chat\`.
2. Copy `plugin.toml`, the root `.js` files (`init.js`, `app.js` and any local module), `src\`
   and `locales\` into it (and `icons\` if the folder has one). `plugin.toml` must sit directly in
   `plugins\scratch-chat\`, not one level deeper.
3. Restart Rune.

Leave `docs\`, `scripts\`, `test\`, `types\` and `dist\` out: the plugin needs none of them,
and the loader reads every `.js`, `.json`, `plugin.toml` and `icons/*.svg` it finds in the folder.
To update, replace those files; your settings and conversations are stored elsewhere and stay.

## 4. The trust prompt

The first time Rune loads an installed plugin it has not approved, it asks. The card reads
**Enable plugin "Scratch Chat"?**, warns that **Scratch Chat 0.1.0 can read and change your files,
run programs and reach the network. Only enable plugins you trust.**, and offers two buttons:
**Not now** and **Enable**.

- **Enable** saves the answer and runs the plugin. Consent is kept per plugin id and per file
  content: the app stores a SHA-256 of the plugin's files with the approval. A different version,
  or any edit to one of the files the app loads, changes that hash and asks again - also after a
  reload. Reinstalling the same bytes does not.
- **Not now** skips the plugin for this launch. It asks again on the next launch, and you can turn
  it on sooner in **Settings > Extensions > Plugins**.
- Turning the plugin off in **Settings > Extensions > Plugins** forgets the approval: turning it
  back on asks again.
- A plugin loaded with `--plugin-dir` (section 1) never asks.

What the approval means, and what it does not, is in [LIMITATIONS.md](LIMITATIONS.md): it lets the
plugin run, it does not confine the agent to a folder.

## 5. Reload or restart

- **First install while Rune is running:** restart Rune. Plugin folders are read at launch, so a
  new folder is not seen before that.
- **Update:** restart, or press **Reload** next to the plugin in **Settings > Extensions > Plugins**.
  With `--plugin-hot` the app watches the plugin folder and reloads it when the files change.
- **After a reload with changed files:** the trust prompt returns, because the files' hash changed.
- The switch in **Settings > Extensions > Plugins** turns the plugin off and on without
  uninstalling.

## 6. Verify it loaded

1. **Settings > Extensions > Plugins**: "Scratch Chat 0.1.0" is listed, enabled, with no error.
2. **Command palette**, group **Scratch Chats**: *New scratch chat*, *Start New Project*,
   *Convert to Project* and *Scratch Chat Settings*.
3. **Sidebar**: *New scratch session* and *New project* below the native actions.
4. **After the first conversation**: the scratch root's project reads **Scratch Chats** (the
   sidebar only looks grouped when it is grouped by project - a host setting).
5. **Settings page** (*Scratch Chat Settings*): the root folder with Show/Change, the two switches
   and the two shortcut rows.

## 7. Uninstall

```powershell
powershell -NoProfile -File scripts\uninstall.ps1
```

| Option | Default | Meaning |
|---|---|---|
| `-Data <path>` | `%APPDATA%\rune-opencode` | where the plugin was installed |
| `-KeepData` | off | keep `<Data>\plugin-data\scratch-chat` (per-plugin data) |
| `-RemoveWorkspaces` | off | also delete `%LOCALAPPDATA%\Scratch Chat`; asks for confirmation first |

It removes `<Data>\plugins\scratch-chat` and, without `-KeepData`, the plugin's data folder
`<Data>\plugin-data\scratch-chat`. The app's database is not touched. The workspace root with your
conversations (`%LOCALAPPDATA%\Scratch Chat`) is **never** touched unless you pass
`-RemoveWorkspaces`, and that deletes every conversation folder under it after you type `DELETE` at
the prompt.

## 8. Troubleshooting

| Symptom | Likely cause | What to do |
|---|---|---|
| The plugin is not listed | the folder is one level too deep or too shallow, Rune was already running, or the install went to another profile folder | check that `%APPDATA%\rune-opencode\plugins\scratch-chat\plugin.toml` exists (or the `-Data` you passed), restart Rune, then look in Settings > Extensions > Plugins |
| `install.ps1` says the destination already exists | an earlier copy is installed | rerun with `-Force` (settings and conversations are kept) |
| `install.ps1` says a file is missing | an incomplete source or zip (often an old archive without `app.js`) | use a full archive or clone; nothing was copied |
| The trust prompt returns every start | a file changed after the approval (edit or different version), or two copies of the plugin exist | approve again; keep one copy at one path; do not edit installed files |
| The prompt was dismissed with "Not now" and nothing works | the plugin is installed but skipped this launch | enable it in Settings > Extensions > Plugins, or relaunch |
| The sidebar works but the menu items are missing | `app.js` was not installed (an old install or archive) | reinstall the current payload, which includes `app.js` |
| `Ctrl+Alt+Shift+N` does nothing | the chord is taken by Windows or another app, or the window is not focused | rebind it in Settings > Shortcuts; the palette command keeps working |
| Deleting a chat says the folder is locked and it stays | the conversation ran shell commands, so the server holds a lock until it exits | restart Rune and delete again, or remove the folder in Explorer; see [LIMITATIONS.md](LIMITATIONS.md) |
| New scratch session does nothing, or the root has no repository | `git` is not on `PATH` | install git, make sure it resolves in a new terminal, restart Rune |
| The root cannot be created | `%LOCALAPPDATA%` is not writable | change the root in the plugin's settings page to a folder you own |
