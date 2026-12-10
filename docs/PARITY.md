# Scratch Chat UI parity

Status: specification read from the code at version 0.1.0 (`plugin.toml`, contract 1.15). It describes
what the user sees so another team can rebuild it without this repository. `mod` is `Ctrl` on
Windows and Linux and `Cmd` on macOS.

The plugin is a native OpenCode Rune plugin: the host draws the window, the sidebar, the menus and
the capsule; the plugin only fills slots with `@opencode/ui` nodes. Section 8 lists the parts that
depend on that host and cannot be carried to another one.

## 1. How to read this document

- Every text in section 3 comes from `locales/en.json` and `locales/es.json`; the key is what the
  code passes to `I18n.T`. Both files carry the same 81 keys in the same order.
- Icons (section 4) are host icon names, passed as strings to `ui.icon` or to a host spec.
- Shortcuts (section 5) are defaults; the user can rebind them in Settings › Shortcuts.
- Section 7 states when each action is visible.

## 2. Surfaces and where each action lives

| Surface | What it draws | Registered by | Visibility |
| --- | --- | --- | --- |
| Sidebar section (`sidebar.section`, order 10) | Two action rows above the session list: "New scratch session" and "New project", each mounting its shortcut chip while hovered | `src/ui.js` (`AddSlot`) | The sidebar exists. In a horizontal layout there is no sidebar. |
| Titlebar items (`AddTitlebarItem`, ids `new-chat` then `new-project`) | Two pills: "New chat" (`prompt`) and "New project" (`grid-plus`), with the same handlers as the sidebar rows; their accessible name adds the effective shortcut in parentheses | `src/ui.js` | Hidden by default (`showTitlebarActions` is off). When the switch is on: horizontal, at the titlebar's end after the host's `+`; vertical (side tabs), at the foot of the sidebar, repeating the two sidebar rows. |
| Composer pill (`AddComposerPill`, id `convert-pill`, order 5) | The "Convert" capsule with `folder-add-left` | `src/ui.js` | The pill's session is the root itself or a folder strictly inside it, and is not busy |
| ≡ menu (app menubar, items order 10-12) | New scratch session, New project, Convert to Project | `src/menubar.js` (app half) | Always on macOS (`menu: "app"`); on Windows and Linux only File…Help exists (`menu: "file"`) |
| Command palette (4 commands, group "Scratch Chats", order 10-13) | New, project, convert, settings | `src/commands.js` | Convert is enabled only while its predicate holds |
| Settings page (`scratch-chat-settings`) | Root path + Show/Change, Init Git switch, titlebar-actions switch (manual override, off by default), two keybind rows | `src/ui.js` (`AddSettingsPage`) | Always |
| Dialog `start-project` | Name and location fields, path preview, Create project | `src/ui.js` (`AddDialog`) | Opened by sidebar row 2, the ≡ item or the palette command |
| Dialog `convert` | Source folder, name and location fields, path preview, Convert | `src/ui.js` (`AddDialog`) | Opened by the pill, the ≡ item or the palette command |

Per action:

- **New scratch chat** (`workspaces.newScratchChat`): creates `<root>\<YYYY-MM-DD>-<slug>`, opens a
  draft there and shows `toast.newChat`. No dialog.
- **New project**: opens `start-project`; on success the folder is created, `git init` runs and the
  host opens a draft in it.
- **Convert**: opens `convert` for the session that invoked it (the pill passes its own `sessionId`
  and `directory`; the palette and the ≡ item pass none and fall back to the routed session). It
  moves a conversation that sits at the root and copies one inside the root; on success the dialog
  closes and shows `toast.adopted` (move) or `toast.converted` (copy).
- **Settings**: opens the plugin's settings page.

## 3. Visible texts (en / es)

Same key in both languages; no text is built in code except numbers and paths.

### 3.1 Commands (palette)

| Key | English | Español | Where it shows |
| --- | --- | --- | --- |
| `command.group` | Scratch Chats | Scratch Chats | Palette: group heading above the four commands |
| `command.new.title` | New scratch chat | Nuevo chat scratch | Palette: command title |
| `command.new.description` | Start a private conversation in a folder of its own under Scratch Chats. | Empieza una conversación privada en su propia carpeta dentro de Scratch Chats. | Palette: command second line |
| `command.project.title` | Start New Project | Nuevo proyecto | Palette: command title |
| `command.project.description` | Create a project folder anywhere and open a new chat inside. | Crea una carpeta de proyecto donde quieras y abre un chat nuevo dentro. | Palette: command second line |
| `command.convert.title` | Convert to Project | Convertir en proyecto | Palette: command title |
| `command.convert.description` | Copy or move this conversation into a project folder of its own. | Copia o mueve esta conversación a una carpeta de proyecto propia. | Palette: command second line |
| `command.settings.title` | Scratch Chat Settings | Ajustes de Scratch Chat | Palette: command title |
| `command.settings.description` | The root folder, the defaults and the shortcut. | La carpeta raíz, los valores por defecto y el atajo. | Palette: command second line |

### 3.2 Sidebar, ≡ menu and pill

| Key | English | Español | Where it shows |
| --- | --- | --- | --- |
| `sidebar.new` | New scratch session | Nueva sesión scratch | Sidebar row 1; ≡ menu item “New” |
| `sidebar.newProject` | New project | Nuevo proyecto | Sidebar row 2; ≡ menu item “Project” |
| `titlebar.new` | New chat | Nuevo chat | Titlebar pill "New chat"; at the sidebar's foot in the vertical layout |
| `titlebar.newProject` | New project | Nuevo proyecto | Titlebar pill "New project"; same placement |
| `session.convert` | Convert to Project… | Convertir en proyecto… | ≡ menu item; composer pill accessible title |
| `pill.convert` | Convert | Convertir | Composer pill: visible label |

### 3.3 Settings page

| Key | English | Español | Where it shows |
| --- | --- | --- | --- |
| `home.rootPending` | The root folder is created on first use. | La carpeta raíz se crea al primer uso. | Settings page: root row description while no root is resolved |
| `settings.title` | Scratch Chats | Scratch Chats | Settings page title; also the settings list title |
| `settings.description` | Where conversations live, and the shortcut. | Dónde viven las conversaciones y el atajo. | Settings page: description under the title |
| `settings.root` | Root folder | Carpeta raíz | Settings page: root row title |
| `settings.change` | Change | Cambiar | Settings page: Change button; also the accessible name of the folder picker button in both dialogs |
| `settings.reveal` | Show | Mostrar | Settings page: Show button |
| `settings.initGit` | Initialize Git in new projects | Inicializar Git en proyectos nuevos | Settings page: switch row title and switch label |
| `settings.initGit.description` | Runs git init when a new project folder is created. | Ejecuta git init al crear la carpeta de un proyecto nuevo. | Settings page: switch row description |
| `settings.titlebarActions` | Show actions in the titlebar | Mostrar acciones en la barra de título | Settings page: switch row title and switch label |
| `settings.titlebarActions.description` | Enable this if you use horizontal tabs. In vertical layout the same actions also appear at the bottom of the sidebar. | Actívalo si usas pestañas horizontales. En vertical, las mismas acciones aparecen también al pie de la barra lateral. | Settings page: switch row description |
| `settings.shortcut` | New scratch chat shortcut | Atajo de nuevo chat scratch | Settings page: new-session row title and keybind label |
| `settings.shortcut.description` | Change it in Settings > Shortcuts. | Cámbialo en Ajustes › Atajos. | Settings page: description of both shortcut rows |
| `settings.shortcut.unbound` | No shortcut bound | Sin atajo asignado | Settings page: shown in a shortcut row when the keybind cannot be read |
| `settings.convertShortcut` | Convert to Project shortcut | Atajo de Convertir en proyecto | Settings page: convert row title and keybind label |

`settings.titlebarActions` is a manual override, off by default: hiding the items only in the
sidebar layout is not possible with the supported API (see [LIMITATIONS](LIMITATIONS.md) §19).

### 3.4 Start New Project dialog

| Key | English | Español | Where it shows |
| --- | --- | --- | --- |
| `dialog.project.title` | Start New Project | Nuevo proyecto | Start New Project: dialog title |
| `dialog.project.name` | Name | Nombre | Start New Project: field label |
| `dialog.project.namePlaceholder` | my-project | mi-proyecto | Start New Project: name placeholder |
| `dialog.project.location` | Location | Ubicación | Start New Project: location label |
| `dialog.project.locationPlaceholder` | Choose a parent folder | Elige una carpeta contenedora | Start New Project: location placeholder |
| `dialog.project.preview` | Folder | Carpeta | Start New Project: caption above the path preview |
| `dialog.project.confirm` | Create project | Crear proyecto | Start New Project: primary button |
| `dialog.project.cancel` | Cancel | Cancelar | Start New Project: cancel button |

### 3.5 Convert to Project dialog

| Key | English | Español | Where it shows |
| --- | --- | --- | --- |
| `dialog.convert.title` | Convert to Project | Convertir en proyecto | Convert: dialog title |
| `dialog.convert.from` | From | Desde | Convert: caption above the source folder |
| `dialog.convert.name` | Name | Nombre | Convert: field label |
| `dialog.convert.namePlaceholder` | my-project | mi-proyecto | Convert: name placeholder |
| `dialog.convert.location` | Location | Ubicación | Convert: location label |
| `dialog.convert.locationPlaceholder` | Choose a parent folder | Elige una carpeta contenedora | Convert: location placeholder |
| `dialog.convert.preview` | Folder | Carpeta | Convert: caption above the path preview |
| `dialog.convert.confirm` | Convert | Convertir | Convert: primary button |
| `dialog.convert.cancel` | Cancel | Cancelar | Convert: cancel button |

### 3.6 Shared button text

| Key | English | Español | Where it shows |
| --- | --- | --- | --- |
| `common.cancel` | Cancel | Cancelar | Defined in both locales; the dialogs use their own cancel keys today |
| `common.working` | Working… | Trabajando… | Either dialog: primary button while its action runs |

### 3.7 Toasts

| Key | English | Español | Where it shows |
| --- | --- | --- | --- |
| `toast.newChat` | Scratch chat ready | Chat de pruebas listo | Info toast after a scratch chat is created |
| `toast.adopted` | Moved into its own folder | Movido a su propia carpeta | Info toast after Convert moves a root conversation |
| `toast.converted` | Converted to a project: {{name}} | Convertido en proyecto: {{name}} | Info toast after Convert copies a chat folder |
| `toast.projectNoGit` | Project created without a Git repository | Proyecto creado sin repositorio Git | Info toast when a project is created but git init failed |

### 3.8 Errors

| Key | English | Español | Where it shows |
| --- | --- | --- | --- |
| `errors.name.empty` | Enter a name. | Escribe un nombre. | Name field: empty or whitespace (`paths.validateName`) |
| `errors.name.tooLong` | Names are at most 64 characters. | Los nombres tienen como máximo 64 caracteres. | Name field: over 64 characters (`validateName`) |
| `errors.name.illegalChars` | A name cannot contain < > : " / \\ \| ? * or %. | Un nombre no puede contener < > : " / \\ \| ? * ni %. | Name field: `< > : " / \\ \| ? * %` or a control character (`validateName`) |
| `errors.name.reservedWord` | That name is reserved by the system. | El sistema reserva ese nombre. | Name field: CON, PRN, AUX, NUL, COM1-9, LPT1-9, with or without extension (`validateName`) |
| `errors.name.trailingDotSpace` | A name cannot end with a dot or a space. | Un nombre no puede terminar en punto o espacio. | Name field: ends with a dot or a space (`validateName`) |
| `errors.name.exists` | That folder already exists. Choose another name. | Esa carpeta ya existe. Elige otro nombre. | Name field: the project folder already exists (`projects.create`); the start dialog maps an existing target to it |
| `errors.target.exists` | That folder already exists. Convert will not overwrite it; choose another name. | Esa carpeta ya existe. Convertir no la sobrescribe: elige otro nombre. | Name field: the convert destination already exists (`convert.plan`/`run`) |
| `errors.path.empty` | Choose a folder. | Elige una carpeta. | Defined in both locales; no module returns it today (an empty path is `path.notAbsolute`) |
| `errors.path.notAbsolute` | Enter a full path. | Escribe una ruta completa. | Location field: not absolute, a wildcard or a control character (`validateDirectory`) |
| `errors.path.missing` | That folder does not exist. | Esa carpeta no existe. | Convert dialog: Location field, the chosen parent is missing (`convert.plan`) |
| `errors.path.notDirectory` | That path is not a folder. | Esa ruta no es una carpeta. | Convert dialog: Location field, the chosen parent is not a directory (`convert.plan`) |
| `errors.path.exists` | That path already exists. | Esa ruta ya existe. | Location field: the path exists but is not a directory (`fs.mkdirs`) |
| `errors.path.notWritable` | That folder cannot be written to. | No se puede escribir en esa carpeta. | Location field or dialog: mkdir failed, or the parent is missing (`fs.mkdirs`, `projects`, `convert.plan`, `workspaces`) |
| `errors.path.illegal` | The path contains characters a command line would reinterpret. | La ruta contiene caracteres que una línea de comandos reinterpretaría. | Location field: the path holds characters a command line would reinterpret (`fs.checkPath`) |
| `errors.root.unavailable` | The root folder is unavailable. | La carpeta raíz no está disponible. | Toast: no `%LOCALAPPDATA%`, or the root has no project row yet (`workspaces.ensureRoot`, `group.ensureNamed`) |
| `errors.git.missing` | Git is not installed. | Git no está instalado. | Toast: `git` cannot start (`fs.gitInit`) |
| `errors.git.failed` | Git could not start a repository. | Git no pudo iniciar un repositorio. | Toast: `git init` failed (`fs.gitInit`, `workspaces.ensureRoot`) |
| `errors.session.notFound` | That conversation no longer exists. | Esa conversación ya no existe. | Dialog: the session is gone (`convert.plan`; `sdk` on a 404) |
| `errors.session.busy` | The conversation is working. Try again when it finishes. | La conversación está trabajando. Inténtalo cuando termine. | Dialog: the conversation is working (`convert.plan`) |
| `errors.session.duplicate` | That session already exists. | Esa sesión ya existe. | Defined in both locales; no module returns it today |
| `errors.copy.failed` | The folder could not be copied. | No se pudo copiar la carpeta. | Convert dialog: `robocopy` failed (`convert.run`) |
| `errors.copy.partial` | The folder could not be copied completely. | La carpeta no se pudo copiar por completo. | Convert dialog: the copy exists but is not a folder, or `git init` failed after it (`convert.run`) |
| `errors.move.failed` | The conversation could not be moved. Its files are where they were. | No se pudo mover la conversación. Sus archivos siguen donde estaban. | Dialog: the session move failed or was not confirmed (`convert.run`) |
| `errors.move.directoryMissing` | The destination folder is missing. | Falta la carpeta de destino. | Convert dialog: the server answered 400 “Directory does not exist” (`sdk.moveSession`) |
| `errors.delete.locked` | The folder is in use and could not be deleted. | La carpeta está en uso y no se pudo eliminar. | Defined in both locales; `fs.removeTree` can still answer it during a rollback, but no UI shows it today |
| `errors.delete.failed` | The conversation could not be deleted. | No se pudo eliminar la conversación. | Defined in both locales; `fs.removeTree` can still answer it during a rollback, but no UI shows it today |
| `errors.convert.sameFolder` | Choose a folder outside the scratch chat. | Elige una carpeta fuera del chat de pruebas. | Convert dialog: the source is not the root or a folder inside it, or the destination overlaps the root or the source (`convert.plan`) |
| `errors.http.error` | The server refused the request. | El servidor rechazó la petición. | Dialog or toast: the server answered a non-2xx status (`sdk`) |
| `errors.network.error` | The app could not reach its server. | La aplicación no pudo conectar con su servidor. | Dialog or toast: no response (`sdk`); also the fallback when a code has no copy |

The dialogs turn a missing key into `errors.network.error` instead of printing the raw key.

## 4. Icons

| Icon name | Where |
| --- | --- |
| `prompt` | Sidebar row "New scratch session"; titlebar item "New chat" |
| `grid-plus` | Sidebar row "New project"; titlebar item "New project" |
| `folder-add-left` | Composer pill Convert |
| `folder` | Folder picker button beside the location field (both dialogs) |
| `comment` | Settings page icon (`AddSettingsPage`) |

All are host icon names: another host needs its own mapping.

## 5. Shortcuts

`mod` = `Ctrl` (Windows/Linux) or `Cmd` (macOS). These are the defaults in `src/keybinds.js`; the
user can change them in Settings › Shortcuts.

| Action | Command id | Windows / Linux | macOS | Where it shows |
| --- | --- | --- | --- | --- |
| New scratch chat | `scratch-chat.new` | `Ctrl+Alt+Shift+N` | `Cmd+Alt+Shift+N` | Palette, ≡ menu chip, sidebar row chip (hover), titlebar item accessible name, plugin settings page (keybind row), Settings › Shortcuts |
| Start New Project | `scratch-chat.project` | `Ctrl+Alt+Shift+M` | `Cmd+Alt+Shift+M` | Palette, ≡ menu chip, sidebar row chip (hover), titlebar item accessible name, Settings › Shortcuts |
| Convert to Project | `scratch-chat.convert` | `Ctrl+Shift+C` | `Cmd+Shift+C` | Palette, ≡ menu chip, plugin settings page (keybind row), Settings › Shortcuts |
| Scratch Chat Settings | `scratch-chat.settings` | none | none | Palette, Settings › Shortcuts |

The plugin settings page draws keybind rows only for New scratch chat and Convert to Project;
the other two appear in the palette and in Settings › Shortcuts.

The shortcut displays are built from the command id, never a literal chord: `ui.keybind({command})`
draws the sidebar chip (the chip shows the user's current binding) and `Commands.Keybind` feeds the
titlebar item's accessible name, so `src/keybinds.js` stays the single source of the defaults.

No default binding uses the plain `Ctrl+Alt+<letter>` form: on Windows `AltGr` sends `Ctrl+Alt`,
and a focused text field receives the chord as typed text
(`features/terminal-surface/src/input.rs:74-75`, `apps/desktop/src/surfaces/browser/prompts/keys.rs:69`). `mod+alt+p` is avoided too: the host binds
it to DemoPause off Windows (`crates/opencode-ui/src/keymap/mod.rs:302`).

## 6. Errors and validation

### 6.1 Names

Validated by `paths.validateName` (project name, convert name):

- not empty or whitespace;
- at most 64 characters;
- no `< > : " / \\ \| ? * %` and no control characters (`\u0000-\u001f`, `\u007f`);
- no trailing dot or space;
- not a reserved device name: `CON`, `PRN`, `AUX`, `NUL`, `COM1`-`COM9`, `LPT1`-`LPT9` (the stem
  before the first dot, case-insensitive).

### 6.2 Locations

Validated by `paths.validateDirectory`: a non-empty absolute path (`C:\...` or
`\\server\share\...`), no `*` or `?`, no control characters.

### 6.3 While typing

Each dialog checks name + location 150 ms after the last keystroke. An empty name is a neutral
"empty" state, not a red error. A folder that already exists is an error (`name.exists`). The
primary button stays disabled until the last check is `ok`.

### 6.4 Which field turns red

In the Convert dialog, `target.exists` and any `name.*` code paint the name field; any `path.*` code
paints the location field; every other code (copy, move, server) shows one dialog-level line and
paints no field. In the Start New Project dialog every check error paints the name field.

## 7. Default paths and visibility rules

### 7.1 Paths

| What | Default | Notes |
| --- | --- | --- |
| Scratch root | `%LOCALAPPDATA%\Scratch Chat` | Stored in settings on first use; changeable in the settings page; never renamed |
| Project parent | `%LOCALAPPDATA%\Scratch-Chat-Projects` | Only when the user has not picked a location; created on demand, and only that exact folder |
| Conversation folder | `<root>\<YYYY-MM-DD>-<slug>` | Local date; slug from the draft prompt or title; `-2`, `-3`… on collision |
| Group name | `Scratch Chats` | The root project's name, set once |

The default root is the OS data folder plus `Scratch Chat`, joined with `paths.joinPath`: `%LOCALAPPDATA%\Scratch Chat` on Windows, `~/Library/Application Support/Scratch Chat` on macOS and `${XDG_DATA_HOME:-~/.local/share}/Scratch Chat` on Linux. The table above keeps the Windows example.

### 7.2 Rules

- `isInsideRoot(root, path)` is true only for a **strict descendant** of the root: the root itself
  is not "inside". Comparison is case-insensitive on Windows and ignores slash direction.
- `samePath(a, b)` compares the whole path with the same tolerance.
- **Convert (pill and palette)**: the session exists, is not busy, and its folder is the root itself
  or strictly inside it (`canConvert`).
- **≡ Convert item**: enabled only while a window half has provided the contract and `canConvert()`
  is true.

## 8. Specific to the Rune host, not portable

- **`AddComposerPill` and the capsule.** The host owns the capsule above the composer: its size, the
  popover frame, placement, focus and dismissal. The plugin only returns a label, an icon, a title
  and a `run`. There is no slot for the composer of an open conversation that would let a plugin draw
  a large block under the input; `new-session.composer.after` belongs to the new-session screen.
  Another host without a pill API cannot reproduce this placement.
- **Slots.** `sidebar.section` is the slot used. The host wraps every
  `sidebar.section` slot in a column with a 10 pt top margin and 8 pt gap
  (`apps/desktop/src/shell/view/sidebar.rs:363`); the plugin cancels 7 of it with `mt: -7` to match
  the native rows' 3 pt (`sidebar.rs:359`). There is no navigation-entry slot and no per-node choice
  of focus ring: the host's default ring is drawn outside the row.
- **App half and Contracts.** `app.js` is the app half (`plugin.defineApp`), runs once per process
  and owns the menubar; the window half provides `scratch-chat.actions` through
  `Contracts.Provide`. The contract is per window: if several windows provide it, the last one wins,
  and it is withdrawn when that window closes. Without an active provider the menu items degrade
  quietly (the Convert item disables).
- **`menu: "app"` is macOS-only.** Windows and Linux draw only File…Help in the ≡ popup
  (`apps/desktop/src/shell/menus/app_menu.rs`: "the app menu is macOS's alone"), so the three items go
  under `file` there; on Windows the ≡ shows Archivo…Ayuda.
- **AltGr on Windows.** A plain `Ctrl+Alt+<letter>` chord reaches a focused editor as text, so no
  default bind uses that shape (citations in section 5).
- **Animation.** The section is a plugin slot mounted without a wrapper: `enter: "fade"` starts its
  entry, but the host lands the first frame, so no cross-fade is visible; `layout: true` glides bounds
  changes like the native rows. The plugin never runs manual animation ticks (they cost work every
  frame and flicker).
