# Scratch Chat — host compatibility

Status: checked 2026-12-10 against OpenCode Rune `0.0.0-dev-1428` (contract 1.19) on Windows. The
plugin declares contract 1.15. This document is the contract between the plugin and its host: what
the plugin relies on, how the host negotiates it, and what to do when the host moves. Module
boundaries are in [ARCH](ARCH.md); the visible behaviour is in [PARITY](PARITY.md).

Line numbers are from 2026-12-10. Host paths are relative to the OpenCode Rune checkout; plugin
paths are relative to this repository. The host checkout is read-only here, but this repository is
edited by several workers, so anchor on the symbol when a line has moved.

## 1. At a glance

| What | Value | Where |
|---|---|---|
| Minimum contract the plugin supports | `1.15` | `plugin.toml` (`contract = "1.15"`) |
| Host contract in the OpenCode Rune checkout | `1.19` | `crates/opencode-plugin-spec/src/generated/registry.rs:7-9` |
| Host contract in the installed app's declarations | `1.19` | `types/opencode.d.ts:1` |
| Installed app build | `0.0.0-dev-1428`, channel `dev` | `%LOCALAPPDATA%\Programs\OpenCode Rune\opencode-cli.version`, `...\install.json` |
| Verdict | Supported: same major, plugin minor 15 ≤ host minor 19 | `crates/opencode-plugin-spec/src/version.rs:51-57` |
| Platform gate | `windows`, `macos`, `linux` (no `web`) | `plugin.toml` (`os`) |

The contract is `MAJOR.MINOR`. A plugin names the contract it *targets*; the host decides whether
it runs it. "Minimum supported" here is the manifest's promise about the oldest host the plugin is
meant to run on, not a switch that hides newer APIs: today's host is 1.19 and the plugin uses it as
a 1.19 host.

Platforms: the code supports the three desktop operating systems. `init.js` reads `App.Platform`
and calls `paths.configurePlatform` (`init.js:70-71`), `src/paths.js` applies per-platform rules
(`src/paths.js:89-97`), and `src/fs.js` has a POSIX branch (`sh` with `test`, `ls`, `mkdir -p`,
`rm -rf`, `cp -R -p -n`) beside the Windows one (`cmd.exe`, `robocopy`). `plugin.toml` therefore
lists `windows`, `macos` and `linux`; `web` is excluded. Only Windows has been verified live:
macOS and Linux are pending real validation.

## 2. How Rune negotiates the contract

### 2.1 The manifest check

`plugin.toml` must carry `contract`, `id`, `name` and `version` (`plugins/plugin.schema.json`). The
host parses `contract` as `MAJOR.MINOR` and rejects anything else, such as `"1"` or `"1.0.0"`
(`crates/opencode-plugin-spec/src/version.rs:29-40`,
`crates/opencode-plugin-runtime/src/sources.rs:74-93`).

A manifest that fails to parse or check becomes a `Found.error`, and the plugin is refused:
`LifeEvent::Refuse(e)` (`apps/desktop/src/plugin_host/runtime/boot.rs:726-727`). It is listed but
never started; the rest of the app keeps running. `--plugin-index` prints the plugin line with its
state and an `error:` line (`apps/desktop/src/plugin_host/mod.rs:693-707`), and Settings ›
Extensions › Plugins shows it as failed (`apps/desktop/src/plugin_host/ui/inspector.rs:480`).

The manifest also gates `os` and `channels`: a mismatch is also a refusal, with the message "Not
for this operating system" (`apps/desktop/src/plugin_host/runtime/boot.rs:730-731`;
`crates/opencode-plugin-runtime/src/boot.rs:129-139`). A host outside `os` (today `web`) refuses
to load the plugin; it does not run it degraded. The manifest currently allows macOS and Linux,
but only Windows has been verified live. Trust is a separate gate: an installed plugin asks
before its first run, while `--plugin-dir` does not
(`crates/opencode-plugin-spec/docs/writing-a-plugin.md`, "Run and install it").

### 2.2 The three outcomes

`ContractVersion::runs` compares the host's version with the plugin's
(`crates/opencode-plugin-spec/src/version.rs:51-57`):

| Host vs plugin | `Compat` | What happens |
|---|---|---|
| Same major, plugin minor ≤ host minor | `Supported` | Loads normally. Our case: 1.15 on 1.19. |
| Same major, plugin minor > host minor | `NewerMinor` | Loads. The policy says the host logs one warning in the console. |
| Different major | `Unsupported` | Manifest error; the plugin is refused (`crates/opencode-plugin-runtime/src/sources.rs:86-92`). |

One gap found in this checkout: `Compat::NewerMinor` is produced
(`crates/opencode-plugin-spec/src/version.rs:55`) but nothing consumes it. `crates/opencode-plugin-runtime/src/sources.rs:88` only
rejects `Unsupported`, so a newer-minor plugin loads *silently* today, despite the documented
warning (`crates/opencode-plugin-spec/contract.json:9`). Treat the warning as policy, not as
something you can rely on seeing.

### 2.3 The declared contract does not restrict the host

The VM is built from the host's own contract, not from the plugin's manifest:
`ctx.contract` and `require("@opencode/plugin").contract` both return the host's version string
(`apps/desktop/src/plugin_host/bridge/ctx.rs:104-105`;
`crates/opencode-plugin-runtime/src/contribs.rs`, `PLUGIN_MODULE`). `GetService` resolves names
against the host's full service list (`apps/desktop/src/plugin_host/services/mod.rs:95-110`), and
the `ctx.Add*` methods exist for every contribution kind the host implements
(`bridge/ctx.rs:177-179`).

Consequences:

- A plugin that declares 1.0 can still call 1.19 APIs on a 1.19 host. The manifest is a
  portability promise, not a sandbox or a feature switch.
- The reverse is the risk: a plugin can pass its tests on the installed host while using APIs its
  declared floor does not have. `test/contract.test.js` checks names against `types/opencode.d.ts`
  (1.19), not `@since`, so it cannot catch that by itself
  (`docs/FINDINGS.md`, §9 "Caveat").
- `ctx.contract` is still useful: it is the host's real version, so it can gate a feature by minor
  version. `typeof` checks remain the precise test.

### 2.4 What fails at use time

The policy covers *optional keys*. It does not cover every name, and several failures are strict:

| Situation | What the host does | Where |
|---|---|---|
| `ctx.GetService("X")` with an unknown name | Throws `there is no service "X"` | `apps/desktop/src/plugin_host/services/mod.rs:152` |
| Service from the other half (e.g. a window service in `app.js`) | Throws "X is a window service: the app half has no window" | `apps/desktop/src/plugin_host/services/mod.rs:109-110` |
| Unknown key in a contribution spec | Warns once per key and ignores it | `crates/opencode-plugin-runtime/src/contribs.rs:183-196`; `contract.json:10` |
| Unknown value for a contract enum (a slot name, an enum prop) | Deserialization error: `unknown SlotName "x", expected one of: …` | `crates/opencode-plugin-spec/src/macros.rs:97-104` |
| Missing method on a service object | Ordinary JS `TypeError` (the service is a plain object) | — |
| A render throws | That surface draws an error card (a shell slot draws nothing); the rest of the shell carries on | `apps/desktop/src/plugin_host/ui/surfaces.rs:1-4` |
| Setup throws | The half ends in `Errored` (shown as failed); the plugin can be reloaded, the app keeps running | `apps/desktop/src/plugin_host/runtime/lifecycle.rs:319-324`; `apps/desktop/src/plugin_host/ui/inspector.rs:480` |

The last two rows are the important distinction. A bad *render* is isolated per surface. A bad
*setup* call, such as `ctx.AddSlot` with a slot that no longer exists, takes the whole half with it,
including every command, dialog and settings page that would have been registered after it.

## 3. The host's compatibility policy

### 3.1 The six rules

`contract.json` is the single source of truth, and its versioning block is the host's promise
(`crates/opencode-plugin-spec/contract.json:7-12`; mirrored in `docs/api.md:11-16`):

1. A plugin names the contract it targets in `plugin.toml`.
2. Minor versions only **add**: optional properties, tokens (each with a fallback), services,
   methods, signals, contribution kinds and enum values. "A plugin that targets 1.0 runs unchanged
   on every 1.x host."
3. A host runs a plugin with the same major version; a newer minor still loads, with one warning.
4. Unknown optional keys warn once per key and fall back to the default; they never throw.
5. A deprecated property, method or token is marked `@deprecated` and "keeps working for the whole
   1.x line. Only contract 2.0 can remove it."
6. Names never change meaning within a major version.

For Scratch Chat this means: within 1.x, expect additions, not removals. A renamed slot or a
changed service contract is a 2.0 event (or a host bug), not something the plugin must absorb
silently.

### 3.2 What is enforced, and what is observed

- Enforcement is by construction and review: the contract is one JSON file, everything else
  (TypeScript declarations, `plugin.schema.json`, API docs, the host's Rust decoders) is generated
  from it (`contract.json:2`), and `cargo run -p opencode-plugin-spec -- --check` is part of the
  host guardrails. The host repository has no automated tests of its own
  (the checkout's `AGENTS.md`, "No tests"), so compatibility is not test-enforced.
- There is **no CHANGELOG** for the plugin contract in `opencode-rune`, and the checkout has a
  single commit, so no rename or removal could be traced through history.
- The `since` annotations in `contract.json` are the de facto changelog. Examples of additions
  after our floor: `ui.listbox`/`ui.option` 1.12, `sidebar.section`, `Sessions.List` and
  `Workspace.PickDirectoryAsync` 1.14, `App.PluginDataDir` 1.15, the `Perf` service 1.16.
- Deprecation is rare so far: in 1.19 the only deprecated values are the `small` and `medium`
  button/enum sizes, kept as aliases of `normal` (`contract.json:414-415`).
- No removal or rename in 1.x is documented, which is consistent with the policy. The sharp edges
  are elsewhere: service lookup and enum decoding throw (§2.4), and the server HTTP API is outside
  the plugin contract entirely.

## 4. What the ecosystem does

The 18 built-in plugins in the checkout's `plugins/` declare the contract they needed, not the
latest one: contracts run from 1.0 to 1.19 (`browser` 1.13, `context` 1.15, `goal` 1.6, `perf`
1.19, `review` 1.1, `ssh` 1.1, `updater` 1.7, `usage` 1.5, `wsl` 1.1, the rest 1.0). They are
compiled into the binary (`Tier::Bundled`, `Origin::Embedded`,
`crates/opencode-plugin-runtime/src/sources.rs:17-35,50-56`) and ship with the app: there are no
independent plugin releases or version pins to the host.

`crates/opencode-plugin-spec/docs/writing-a-plugin.md` tells authors to name the targeted contract
("Any 1.x host runs a 1.0 plugin", line 40) and to inspect a run with `--plugin-index` (line 216).
It gives no feature-detection recipe. In practice the built-ins rely on the policy and use ad-hoc
guards: for example, `plugins/context/raw_modal.js:127` tries an optional argument and retries
without it, while most call their services directly.

## 5. What Scratch Chat depends on

### 5.1 Inventory

Services, by file (every one is an unguarded `ctx.GetService` unless noted):

| Half / file | Services | Where |
|---|---|---|
| window, `init.js` | `Process`, `Server`, `Store`, `Layout`, `Sessions`, `I18n`, `Contracts`, `Commands`, `App` | `init.js:57-65` |
| window, `ui.js` | `Sessions`, `Dialog`, `System`, `Workspace`, `Commands`, `Toast`, `I18n` | `ui.js:75-81` |
| window, `commands.js` | `Toast`, `Layout` | `commands.js:10-11` |
| app, `menubar.js` | `App`, `Toast` | `menubar.js:16-17` |
| app, `app.js` | `I18n`, `Contracts` | `app.js:11-12` |

Context methods: `ctx.CreateSignal` (`init.js:74`, `ui.js:84,578`),
`ctx.CreateEditor` (`ui.js:93-96`).

Contributions:

| Contribution | Count | Where |
|---|---|---|
| `AddSlot` (`sidebar.section`, order 10) | 1 | `ui.js:999` via `src/section.js:12-14` |
| `AddTitlebarItem` | 2 | `ui.js:1025`, `ui.js:1040` |
| `AddDialog` (`start-project`, `convert`) | 2 | `ui.js:1055`, `ui.js:1063` |
| `AddComposerPill` (`convert-pill`) | 1 | `ui.js:1093` |
| `AddSettingsPage` | 1 | `ui.js:1112` |
| `AddCommand` | 4 | `commands.js:39,51,65,81` |
| `AddMenubarItem` | 3 | `menubar.js:48,60,71` |

Service members:

| Service | Members used | Where |
|---|---|---|
| `Server` | `RequestAsync`, `EncodeUri` | `src/sdk.js:69`, `src/sdk.js:55` |
| `Process` | `RunAsync` (guarded: a missing method yields failed results) | `src/fs.js:187-191` |
| `Store` | `Value(name, default).Get/Set` | `src/state.js:135-136` and the accessors below |
| `Sessions` | `List` (guarded), `Get`, `Routed`, `Changed`, `RoutedChanged` | `src/workspaces.js:213-219`; `ui.js:160,456,1087,1148,1151`; `src/convert.js:83` |
| `Layout` | `OpenDraft`, `OpenSettings` | `src/workspaces.js:182,199`, `src/projects.js:174`, `commands.js:89` |
| `Commands` | `Keybind`, `Run` | `ui.js:636-637,1018`; `init.js:98` |
| `Dialog` | `Open`, `Close`, `IsOpen` | `ui.js:444,481,507,550,842,980,1165-1183` |
| `Toast` | `Info`, `Error` | `ui.js:178-187,510,556`; `commands.js`; `menubar.js` |
| `Workspace` | `PickDirectoryAsync` (since 1.14) | `ui.js:195,303` |
| `System` | `Reveal` | `ui.js:319` |
| `I18n` | `T`, `Locale` | throughout; `ui.js:127` |
| `Contracts` | `Provide` (window), `Use` (app) | `init.js:96`; `app.js:23` |
| `App` | `Platform` | `init.js:70`; `menubar.js:20` |

UI nodes used (`ui.js`): `button`, `col`, `dialogHeader`, `field`, `icon`, `iconButton`,
`keybind`, `row`, `settingsList`, `settingsRow`, `switch`, `text`. Their `@since` values are in
`types/opencode.d.ts`; `test/contract.test.js` checks that each name exists there.

Host server HTTP API used through `Server.RequestAsync` (`src/sdk.js`): `GET /api/location`,
`POST /api/session`, `GET /api/session/{id}`, `GET /api/session/{id}/message`,
`POST /api/session/{id}/move`, `PATCH /api/project/{id}`, `POST /api/vcs/init`, `GET /api/project`.
This is the OpenCode server's API, not the plugin contract; it has its own evolution.

### 5.2 Break-first zones, in order

1. **Setup-time service lookups** (`init.js:57-65`, `ui.js:75-81`, `commands.js:10-11`,
   `menubar.js:16-17`, `app.js:11-12`). A removed or renamed service throws
   (`services/mod.rs:152`) and aborts the whole half before anything registers. The window half
   would lose every surface; the app half would lose the menubar.
2. **Contribution registration** (`ui.js:999-1112`, `commands.js:39-81`, `menubar.js:48-71`). A
   missing `ctx.Add*` is a `TypeError`; a slot or enum value no longer in the contract is a decode
   error (`crates/opencode-plugin-spec/src/macros.rs:97-104`). Same blast radius: the whole half.
3. **`Store.Value` at setup** (`state.js:135-136`). There is no fallback: without `Store` the half
   cannot start, and settings/bookkeeping have no other home.
4. **Server HTTP wire** (`sdk.js:55,69` and the endpoints above). A changed payload or status is
   not a contract event; it surfaces as `http.error`/`network.error`, or worse, as a wrong
   `projectID`/`subpath`/`directory` and a mis-grouped sidebar. The code already unwraps `data` and
   tolerates missing optional fields, but it trusts the shapes it reads.
5. **Service shapes read at use** (`Sessions.Get` fields such as `directory`, `busy`, `title`;
   `Dialog.*`, `Commands.Keybind`, `Toast.*`, the folder picker, `System.Reveal`). Most calls sit in
   `try`/`catch` (`ui.js:1137-1145` `connect`, `src/fs.js`, `menubar.js:23-30`), so they hide or
   degrade; an unguarded path would throw a `TypeError`.
6. **Render-time UI props and enums** (`ui.js` render bodies). The least destructive zone: the
   host isolates a failed render to that surface (`apps/desktop/src/plugin_host/ui/surfaces.rs:1-4`). Unknown *optional* props warn
   and take their default (`contract.json:10`); unknown enum values fail that render.

Outside all of it: on a platform not listed in `os` (today `web`) the manifest refuses the plugin
before any of this runs.

## 6. Proposed adaptation layer (not implemented)

### 6.1 Principles

- **Never throw from setup.** One missing surface must not cost the others.
- **Detect, don't assume.** `typeof` for methods and contributions, `try`/`catch` for service
  lookup, `ctx.contract` for coarse version gates.
- **Always leave one path.** Every sidebar/titlebar/pill action also exists as a palette command
  and (for the main actions) a menubar item, so losing a surface is never losing the feature.
- **Warn once.** One `console.warn` per missing capability, never per frame or per render.
- **Prefer a smaller UI to a broken one.** Hide or disable a control whose API is missing.

### 6.2 A `src/compat.js` sketch

```js
// Proposal only. Not implemented.
function createCompat() {
  const seen = Object.create(null);
  function miss(what, error) {
    if (seen[what]) return null;
    seen[what] = true;
    try {
      console.warn("[scratch-chat] missing host capability: " + what + (error ? " (" + error + ")" : ""));
    } catch (e) {}
    return null;
  }
  return {
    service(ctx, name) {
      try {
        return ctx.GetService(name);
      } catch (e) {
        return miss("service " + name, e);
      }
    },
    has(obj, name) {
      return !!obj && typeof obj[name] === "function";
    },
    call(obj, name, fn) {
      if (!obj || typeof obj[name] !== "function") return miss("method " + name);
      try {
        return fn(obj[name]);
      } catch (e) {
        return miss("method " + name, e);
      }
    },
    add(ctx, method, spec) {
      if (typeof ctx[method] !== "function") return miss("contribution " + method);
      try {
        return ctx[method](spec);
      } catch (e) {
        return miss("contribution " + method, e);
      }
    },
  };
}
```

Wiring it would mean: keep the services the plugin cannot work without explicit (today `Store` is
the clearest example), take the rest through `compat.service`, register every `Add*` through
`compat.add`, and pass capability flags (`picker`, `titlebar`, `pill`, `settingsPage`) to the
modules that draw them.

### 6.3 Per-surface fallbacks

| Surface | Today | If its API is missing (proposal) |
|---|---|---|
| Sidebar rows | `AddSlot` unguarded | Skip the section; both actions stay in the palette and the ≡ menu |
| Titlebar pills | `AddTitlebarItem` ×2 | Skip; the same actions stay in the sidebar and palette |
| Composer pill | `AddComposerPill` | Skip; Convert stays in the palette and ≡ menu |
| Dialogs | `AddDialog` ×2 | Skip the dialog; the command shows a toast |
| Settings page | `AddSettingsPage` | Skip the page; the settings command toasts |
| Commands | `AddCommand` ×4 | If none registers, the plugin has no entry point: log once |
| Menubar items | `AddMenubarItem` ×3 | The app half keeps running; window actions still exist |
| Folder picker | `Workspace.PickDirectoryAsync` | Hide the picker button; the path field stays typeable |
| Show in Explorer | `System.Reveal` | Disable the Show button |
| Shortcut chips | `Commands.Keybind` | Already falls back to `null` (`ui.js:636-637,1018`) |
| Session list | `Sessions.List` | Already guarded (`src/workspaces.js:213-219`) |
| Store | `Store.Value` | In-memory fallback: the session works, persistence is lost |
| Process | `Process.RunAsync` | Already degrades to failed results (`src/fs.js:187-191`) |
| Host signals | `Sessions.Changed` etc. | Already no-ops when absent (`ui.js:1137-1145`) |
| Contracts | `Contracts.Provide`/`Use` | `Use` already degrades in the menubar; wrap `Provide` too |

### 6.4 Tests to add

- **`@since` audit** in `test/contract.test.js`: parse the `@since` tags of every used symbol from
  `types/opencode.d.ts` and fail when one is higher than `plugin.toml`'s contract.
- **Slot audit**: assert every `at:` value is in the `SlotName` union.
- **Setup resilience**: a fake `ctx` that throws for one service or one `Add*` and records the
  rest; assert the other surfaces still register and no error escapes.
- **Manifest audit**: when the installed host version is readable, assert
  `plugin contract ≤ host contract` (skip otherwise).

### 6.5 What an adapter cannot fix

- A major version bump: the host refuses the plugin by design
  (`crates/opencode-plugin-runtime/src/sources.rs:88-92`); the plugin must
  be ported.
- The server HTTP API: shape changes must be fixed in `src/sdk.js` (and tested against a private
  server, `scripts/validate.ps1 -WithServer`).
- A method that keeps its name and signature but changes meaning: only a behavioural test catches
  it.
- A VM or compile failure in the host itself.

## 7. Updating when the host changes

1. **Record the old state**: the app build (`opencode-cli.version`) and the contract. Running
   `opencode-desktop --write-plugin-types <tmp>` writes the author files for the host's contract
   and prints `contract X.Y` (`apps/desktop/src/plugin_host/runtime/types.rs:9-35`).
2. **Update the app**, then regenerate into a fresh temporary folder with the same command.
3. **Diff the declarations**: `<tmp>/opencode.d.ts`, `<tmp>/types/*.d.ts` and
   `<tmp>/plugin.schema.json` against `types/` and the schema path in `plugin.toml`. Classify every
   change: addition (safe), deprecation (plan a migration), removal or rename (stop unless the
   host's major version changed).
4. **Compare contracts**: `plugin.toml`'s `contract` against the host's. Same major and plugin minor ≤ host
   minor: supported. Host major 2 or more: the plugin will be refused; port it, do not patch
   around the refusal.
5. **Run the headless harness**: `powershell -ExecutionPolicy Bypass -File scripts\validate.ps1`.
   Phase A boots `opencode-desktop --plugin-dir <repo> --plugin-index --snap <png>` under an
   isolated `RUNE_DIRS_ROOT` and asserts the plugin is listed, not `Failed`, with its four
   commands and its `sidebar.section` slot (and no `home.main` card). `-WithServer` also runs the
   flows against a private server.
6. **Run the pure tests**: `node --test test/*.test.js`.
7. **Open a windowed run** with `--plugin-dir <repo> --plugin-hot` and check what `--plugin-index`
   does not list: both dialogs, the settings page, the composer pill, the menubar and one real
   conversion. Use a scratch `RUNE_DIRS_ROOT`; never point a windowed run at your own server.
8. **Update this document** (§5 inventory, §9 matrix) and bump `plugin.toml`'s version and
   `CHANGELOG.md` when behaviour or compatibility changed.

## 8. If a slot or API disappears

1. **Check the host's major version first.** If it is 2.x, the plugin is refused and the answer is
   a port, not a workaround.
2. **Confirm the removal** in the declarations diff (`--write-plugin-types`) and with
   `--plugin-index`. A 1.x removal contradicts `contract.json:11-12`; report it upstream instead
   of silently accepting it.
3. **Detect it at runtime**: `typeof ctx.AddX === "function"`,
   `typeof Service.Method === "function"`, or `try { ctx.GetService(name) } catch`.
4. **Fall back**: another published slot with the same props, a palette command, a dialog opened
   from the command, a settings row instead of a page, or a hidden/disabled control.
5. **Degrade, never throw**: log once, keep the rest of the half registered, and leave the user a
   path to the feature. A missing decorative surface should cost only that surface.
6. **Never**: assume the old name, poll for the API, retry every frame, re-add the same
   contribution in a loop, or raise `plugin.toml`'s contract to the host's just to silence a
   warning (that would drop older hosts for no gain).

## 9. Tested versions

Only the installed host has been exercised. "Not tested" is not "known broken"; it is unverified.

| Host contract | App build | OS | Channel | Plugin | Result |
|---|---|---|---|---|---|
| 1.19 | `0.0.0-dev-1428` | Windows 10/11 | dev | 0.1.0 | In use; the only verified configuration |
| 1.15–1.18 | any 1.x | Windows | any | 0.1.0 | Not tested; expected to run (declared floor 1.15) |
| 1.19 | any | macOS / Linux | any | 0.1.0 | Supported in code and allowed by the manifest; pending real validation |
| 1.19 | any | web | any | 0.1.0 | Refused: `web` is not in `os` (`apps/desktop/src/plugin_host/runtime/boot.rs:730-731`) |
| < 1.15 | any | Windows | any | 0.1.0 | Not supported: the manifest targets a newer minor; the host may load it but APIs can be missing |
| 2.x | any | any | any | 0.1.0 | Refused: different major (`crates/opencode-plugin-runtime/src/sources.rs:88-92`) |

## 10. References

Host (OpenCode Rune checkout):

- `crates/opencode-plugin-spec/contract.json` — the contract and its versioning rules.
- `crates/opencode-plugin-spec/src/version.rs` — `ContractVersion`, `Compat`, `runs`.
- `crates/opencode-plugin-spec/src/generated/registry.rs` — `CONTRACT = "1.19"`.
- `crates/opencode-plugin-runtime/src/sources.rs` — manifest parsing and refusal.
- `apps/desktop/src/plugin_host/runtime/boot.rs` and `lifecycle.rs` — load/refuse/error.
- `apps/desktop/src/plugin_host/services/mod.rs` and `bridge/ctx.rs` — services and `ctx`.
- `crates/opencode-plugin-spec/docs/api.md` and `docs/writing-a-plugin.md` — the published guide.

Plugin:

- [ARCH.md](ARCH.md) — module boundaries and the host facts behind the design.
- [PARITY.md](PARITY.md) — surfaces, texts and visibility rules.
- [FINDINGS.md](FINDINGS.md) — the evidence register, including §9 on the contract floor.
- [LIMITATIONS.md](LIMITATIONS.md) — what the host API cannot do.