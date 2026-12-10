# Installing Scratch Chat

Scratch Chat is a per-user plugin: nothing needs administrator rights, and every route below
installs for the current user only. There are three ways to run it - a development loop that
installs nothing, a per-user install with the platform's script, and a manual copy - followed by
the trust prompt, reload, verification, uninstall and troubleshooting.

## Platforms

`plugin.toml` declares `os = ["windows", "macos", "linux"]` and `contract = "1.15"`. `web` is
deliberately left out (the plugin needs a desktop process), so the host only loads it on the
platforms it declares.

| OS | Status |
|---|---|
| Windows | Verified live: the only platform exercised end to end. |
| macOS | Supported in code (the file layer has a POSIX branch). Not yet validated on a real Mac. |
| Linux | Supported in code. Not yet validated on a real distribution. |

"Supported in code" means the plugin and its scripts handle the platform, but nothing has been
run on it yet: treat the first macOS or Linux install as a test, and report what fails.

## Requirements

- **OpenCode Rune** with plugin contract **1.15** or newer (`plugin.toml` declares
  `contract = "1.15"`; a newer 1.x host runs it).
- **Git** on `PATH`: the plugin creates the scratch root's repository and the repository of a
  new or converted project.
- **Windows:** PowerShell **5.1** or newer for the scripts in `scripts\` (`install.ps1`,
  `uninstall.ps1`, `validate.ps1`; they also run on PowerShell 7).
- **macOS/Linux:** `bash` for `scripts/install.sh` (it uses bash arrays and process
  substitution, so `sh` is not enough).
- No administrator rights: everything stays in your own user folders.

## Where things live

Rune's data folder (`<Data>`) is per OS, and the plugin always goes to `<Data>/plugins/scratch-chat`:

| OS | `<Data>` | Plugin folder | Plugin data |
|---|---|---|---|
| Windows | `%APPDATA%\rune-opencode` | `<Data>\plugins\scratch-chat` | `<Data>\plugin-data\scratch-chat` |
| macOS | `~/Library/Application Support/rune-opencode` | `<Data>/plugins/scratch-chat` | `<Data>/plugin-data/scratch-chat` |
| Linux | `${XDG_DATA_HOME:-~/.local/share}/rune-opencode` | `<Data>/plugins/scratch-chat` | `<Data>/plugin-data/scratch-chat` |

- `<Data>/plugin-data/scratch-chat` holds the plugin's global stores (settings and
  bookkeeping). It sits outside the plugin folder, so an update or reinstall keeps it.
- Stable and beta builds use their own data folder names (`rune-opencode.stable`,
  `rune-opencode.beta`); pass `-Data`/`--data` when yours differs.
- On Linux, keep `XDG_DATA_HOME` absolute: the XDG spec only honors an absolute value, and the
  plugin's own lookup ignores a relative one. `install.sh` uses the variable as given.
- The workspace root with your conversations is a separate folder, `Scratch Chat` inside the
  OS's local app data (`%LOCALAPPDATA%\Scratch Chat` on Windows,
  `~/Library/Application Support/Scratch Chat` on macOS,
  `${XDG_DATA_HOME:-~/.local/share}/Scratch Chat` on Linux). The install scripts never touch it.

## 1. Development loop: no install

For working on the plugin itself. Point the app at the folder: nothing is copied, nothing is
added to the data folder, and the trust prompt does not apply.

PowerShell (Windows):

```powershell
$repo = "C:\Users\you\Desktop\opencode-rune-plugins\scratch-chat"
$app  = "$env:LOCALAPPDATA\Programs\OpenCode Rune\opencode-desktop.exe"
& $app --plugin-dir $repo --plugin-hot
```

bash (macOS/Linux):

```bash
repo="$HOME/opencode-rune-plugins/scratch-chat"   # the folder with plugin.toml
rune="/path/to/opencode-desktop"                  # the OpenCode (Rune) executable
"$rune" --plugin-dir "$repo" --plugin-hot
```

On macOS the executable is inside the app bundle
(`/Applications/OpenCode (Rune).app/Contents/MacOS/opencode-desktop`); on Linux use the binary
from your AppImage, DEB or RPM install.

- `--plugin-dir` loads the folder as it is on disk: no build step, no copy. It accepts one
  plugin folder (the one with `plugin.toml`) or a folder of them.
- `--plugin-hot` watches the loaded plugin folders and reloads them when a file changes. Drop
  it when you no longer want reloads.
- A plugin passed on the command line is not an installed plugin, so it runs without asking.
- `--plugin-index` prints what the plugin registers without opening a window; the validation
  harness in section 9 uses it.

## 2. Install with the script

Windows:

```powershell
powershell -NoProfile -File scripts\install.ps1
```

macOS/Linux:

```bash
bash scripts/install.sh
```

Both read the plugin id from `plugin.toml` (here `scratch-chat`) and install into
`<Data>/plugins/<id>` under the data folder for your OS (above). They give the same guarantees:

- The id must be one the host accepts (lowercase letters, digits and hyphens, starting with a
  letter, 64 characters at most).
- The destination must be strictly inside `<Data>/plugins`; a destination that is a file, a
  link (POSIX) or holds a different plugin id is refused.
- Nothing outside `<Data>/plugins/<id>` is written or removed. `<Data>/plugin-data/<id>` and the
  app's database are kept.
- An update with `-Force`/`--force` copies the new files over the old ones and removes files that
  are no longer part of the plugin, only inside the plugin folder.

Options:

| Windows (`install.ps1`) | macOS/Linux (`install.sh`) | Default | Meaning |
|---|---|---|---|
| `-Source <path>` | `--source <dir>` | the repository root (the parent of `scripts/`) | where to copy from |
| `-Data <path>` | `--data <dir>` | the OS data folder above | Rune's data folder |
| `-Force` | `--force` | off | update an existing install in place |
| `-WhatIf` | `--dry-run` | off | print what would be copied or removed, change nothing |

From an unpacked zip, point the script at the extracted folder (the archive has `plugin.toml` at
its root and both install scripts):

```powershell
Expand-Archive -LiteralPath dist\scratch-chat-<version>.zip -DestinationPath "$env:TEMP\scratch-chat"
powershell -NoProfile -File scripts\install.ps1 -Source "$env:TEMP\scratch-chat"
```

```bash
unzip dist/scratch-chat-<version>.zip -d "$HOME/scratch-chat"
bash scripts/install.sh --source "$HOME/scratch-chat"
```

The script stops before copying anything when a file `plugin.toml` names is missing (often an
old archive without `app.js`), and warns when `src/` or `locales/` is absent.

It copies only what the app loads at runtime: `plugin.toml`, the root `.js` files (`init.js`,
`app.js` and any local module), `src/`, `locales/` and, when present, `icons/`, `README.md` and
`README.es.md`. Nothing else: no `docs/`, `scripts/`, `test/`, `types/` or `dist/`.

Without force, an existing install is refused with exit status 1. With force it is updated in
place; your settings (the app's database and `<Data>/plugin-data/<id>`) and your conversations
are never touched. Run the scripts with `-File`/`bash` as above so the exit status reaches the
caller: 0 means success (or a completed preview), 1 means it stopped and the message says why.

After installing, restart Rune and accept the trust prompt (sections 4 and 5).

## 3. Manual copy

Installing by hand is the same payload in the same place:

1. Create the plugin folder: `%APPDATA%\rune-opencode\plugins\scratch-chat\` on Windows,
   `~/Library/Application Support/rune-opencode/plugins/scratch-chat/` on macOS, or
   `${XDG_DATA_HOME:-~/.local/share}/rune-opencode/plugins/scratch-chat/` on Linux.
2. Copy `plugin.toml`, the root `.js` files (`init.js`, `app.js` and any local module), `src/`
   and `locales/` into it (and `icons/` if the folder has one). `plugin.toml` must sit directly
   in `plugins/scratch-chat/`, not one level deeper.
3. Restart Rune.

Leave `docs/`, `scripts/`, `test/`, `types/` and `dist/` out: the plugin needs none of them,
and the loader reads every `.js`, `.json`, `plugin.toml` and `icons/*.svg` it finds in the
folder. To update, replace those files; your settings and conversations are stored elsewhere
and stay.

## 4. The trust prompt

The first time Rune loads an installed plugin it has not approved, it asks. The card reads
**Enable plugin "Scratch Chat"?**, warns that **Scratch Chat 0.1.0 can read and change your
files, run programs and reach the network. Only enable plugins you trust.**, and offers two
buttons: **Not now** and **Enable**.

- **Enable** saves the answer and runs the plugin. Consent is kept per plugin id and per file
  content: the app stores a SHA-256 of the plugin's files with the approval. A different
  version, or any edit to one of the files the app loads, changes that hash and asks again -
  also after a reload. Reinstalling the same bytes does not.
- **Not now** skips the plugin for this launch. It asks again on the next launch, and you can
  turn it on sooner in **Settings > Extensions > Plugins**.
- Turning the plugin off in **Settings > Extensions > Plugins** forgets the approval: turning it
  back on asks again.
- A plugin loaded with `--plugin-dir` (section 1) never asks.

What the approval means, and what it does not, is in [LIMITATIONS.md](LIMITATIONS.md): it lets
the plugin run, it does not confine the agent to a folder.

## 5. Reload or restart

- **First install while Rune is running:** restart Rune. Plugin folders are read at launch, so
  a new folder is not seen before that.
- **Update:** restart, or press **Reload** next to the plugin in **Settings > Extensions >
  Plugins**. With `--plugin-hot` the app watches the plugin folder and reloads it when the
  files change.
- **After a reload with changed files:** the trust prompt returns, because the files' hash
  changed.
- The switch in **Settings > Extensions > Plugins** turns the plugin off and on without
  uninstalling.

## 6. Verify it loaded

1. **Settings > Extensions > Plugins**: "Scratch Chat 0.1.0" is listed, enabled, with no error.
2. **Command palette**, group **Scratch Chats**: *New scratch chat*, *Start New Project*,
   *Convert to Project* and *Scratch Chat Settings*.
3. **Sidebar**: *New scratch session* and *New project* below the native actions.
4. **After the first conversation**: the scratch root's project reads **Scratch Chats** (the
   sidebar only looks grouped when it is grouped by project - a host setting).
5. **Settings page** (*Scratch Chat Settings*): the root folder with Show/Change, the two
   switches and the two shortcut rows.

On Windows, `scripts\validate.ps1` checks 1-3 automatically (section 9).

## 7. Uninstall

Windows:

```powershell
powershell -NoProfile -File scripts\uninstall.ps1
```

| Option | Default | Meaning |
|---|---|---|
| `-Data <path>` | `%APPDATA%\rune-opencode` | where the plugin was installed |
| `-KeepData` | off | keep `<Data>\plugin-data\scratch-chat` (settings and bookkeeping) |
| `-RemoveWorkspaces` | off | also delete the workspace root and every conversation in it; asks for confirmation first |

It removes `<Data>\plugins\scratch-chat` and, without `-KeepData`, the plugin's data folder
`<Data>\plugin-data\scratch-chat`. The app's database is not touched. The workspace root with
your conversations (`%LOCALAPPDATA%\Scratch Chat`) is **never** touched unless you pass
`-RemoveWorkspaces`, and that deletes every conversation folder under it after you type
`DELETE` at the prompt.

macOS and Linux have no uninstall script yet; delete the same two folders by hand:

```bash
data="${XDG_DATA_HOME:-$HOME/.local/share}/rune-opencode"   # Linux
# data="$HOME/Library/Application Support/rune-opencode"    # macOS
rm -rf "$data/plugins/scratch-chat"        # the plugin
rm -rf "$data/plugin-data/scratch-chat"    # settings and bookkeeping; skip to keep them
```

The workspace root with the conversations is separate; remove it yourself only if you want to
lose them. Restart Rune afterwards.

## 8. Troubleshooting

| Symptom | Likely cause | What to do |
|---|---|---|
| The plugin is not listed | the folder is one level too deep or too shallow, Rune was already running, or the install went to another profile folder | check that `plugin.toml` exists at `<Data>/plugins/scratch-chat/plugin.toml` (or the `-Data`/`--data` you passed), restart Rune, then look in Settings > Extensions > Plugins |
| The install script says the destination already exists | an earlier copy is installed | rerun with `-Force` (Windows) or `--force` (macOS/Linux); settings and conversations are kept |
| The install script says a file is missing | an incomplete source or zip (often an old archive without `app.js`) | use a full archive or clone; nothing was copied |
| The trust prompt returns every start | a file changed after the approval (edit or different version), or two copies of the plugin exist | approve again; keep one copy at one path; do not edit installed files |
| The prompt was dismissed with "Not now" and nothing works | the plugin is installed but skipped this launch | enable it in Settings > Extensions > Plugins, or relaunch |
| The sidebar works but the menu items are missing | `app.js` was not installed (an old install or archive) | reinstall the current payload, which includes `app.js` |
| A shortcut does nothing | the chord is taken by the OS or another app, or the window is not focused | rebind it in Settings > Shortcuts; the palette command keeps working |
| Deleting a chat says the folder is locked and it stays | the conversation ran shell commands, so the server holds a lock until it exits | restart Rune and delete again, or remove the folder in the file manager; see [LIMITATIONS.md](LIMITATIONS.md) |
| New scratch session does nothing, or the root has no repository | `git` is not on `PATH` | install git, make sure it resolves in a new terminal, restart Rune |
| The root cannot be created | the OS's local app data folder is not writable | change the root in the plugin's settings page to a folder you own |
| Linux: the plugin installs somewhere unexpected | `XDG_DATA_HOME` is relative | set it to an absolute path (or unset it) and rerun `install.sh` |
| macOS/Linux: the plugin fails to load or a file action errors | the platform is supported in code but not yet validated | note the error from Settings > Extensions > Plugins; the POSIX file layer is the first suspect |

## 9. Verification harness (Windows)

`scripts/validate.ps1` is the real validation harness, and it needs the app installed at
`%LOCALAPPDATA%\Programs\OpenCode Rune` (`opencode-desktop.exe`; `-WithServer` also needs
`opencode-cli.exe` beside it):

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\validate.ps1
```

- **Phase A (always, headless):** boots the app with `--plugin-index --snap` under its own
  `RUNE_DIRS_ROOT`, and asserts that the index lists `scratch-chat` in a non-Failed state, its
  four commands and its `sidebar.section` slot (and no `home.main` card).
- **Phase B (`-WithServer`):** starts a **private** OpenCode server whose global directories,
  database and password all live under the harness root, then exercises over HTTP what the
  plugin does (a folder per chat inside a git-rooted group, `POST /api/session`, one shared
  projectID, the project rename, a session move and cleanup). It never contacts your server:
  port `4096` is refused, and `0` picks a free port.
- The root must live under `%TEMP%`: the harness deletes it afterwards. `-Keep` keeps the files
  for inspection.
- Never run a windowed `RUNE_DIRS_ROOT` run: a release build starts no sidecar and would talk
  to your own server.

There is no `validate.sh` yet: on macOS and Linux, verify by hand (section 6) until the harness
is ported.