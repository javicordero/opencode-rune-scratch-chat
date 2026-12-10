// Scratch Chat UI: the sidebar's two rows, the settings page and the two dialogs (Start New
// Project, Convert to Project). Renders are synchronous and read cached state; every write goes
// through `task.spawn` and comes back as a Result the view translates.

"use strict";

const ui = require("@opencode/ui");
const actions = require("./actions");
const paths = require("./paths");
const convertModule = require("./convert");
const block = require("./section");
const titlebar = require("./titlebar");

// Style objects every render shares, frozen once (the host decodes a frozen object a single time).
// The sidebar's native action rows (sidebar.rs `action_row`): 28pt, px-8, gap-8, radius 6, a
// 13pt/440 label and a 16pt icon in `text-faint` that go to `text-base` while the row is
// hovered or focused, with `surface-hover` and `surface-press` fills and an instant change.
const NAV_ROW = Object.freeze({
    w: "full",
    h: 28,
    px: 8,
    gap: 8,
    align: "center",
    radius: 6,
    role: "button",
    focusable: true,
    hoverGroup: true,
    hover: "surface-hover",
    press: "surface-press",
    hoverTransition: "instant",
});
const NAV_WORDS = Object.freeze({
    size: 13,
    weight: 440,
    lineHeight: 16,
    color: "text-faint",
    hoverGroupColor: "text-base",
    truncate: true,
    shrink: true,
    minW: 0,
    grow: 1,
});
const NAV_ICON = Object.freeze({ size: 16, color: "text-faint", hoverGroupColor: "text-base" });
const FIELD_LABEL = Object.freeze({ size: 13, weight: "medium", lineHeight: 16, color: "text-chrome" });
const FIELD_HELP = Object.freeze({ size: 11, weight: "regular", lineHeight: 16, color: "text-weak", wrap: true });
const ERROR_LINE = Object.freeze({
    size: 11,
    weight: "regular",
    lineHeight: 16,
    color: "status-danger",
    wrap: true,
});
const PATH_PREVIEW = Object.freeze({
    size: 11,
    weight: "regular",
    lineHeight: 16,
    mono: true,
    color: "text-weak",
    wrap: true,
    selectable: true,
    dir: "ltr",
});
// A check result the dialogs render: idle, checking, a translated error, an empty start, or valid.
function idleCheck() {
    return { kind: "idle" };
}

function createUi(ctx, deps) {
    const t = deps.t;
    const state = deps.state;
    const workspaces = deps.workspaces;
    const projects = deps.projects;
    const convert = deps.convert;

    const Sessions = ctx.GetService("Sessions");
    const Dialog = ctx.GetService("Dialog");
    const System = ctx.GetService("System");
    const Workspace = ctx.GetService("Workspace");
    const Commands = ctx.GetService("Commands");
    const Toast = ctx.GetService("Toast");
    const I18n = ctx.GetService("I18n");

    // Own redraw signal: every handler bumps `rev` and fires it, and every memo carries `rev`.
    const changed = ctx.CreateSignal();
    let rev = 0;

    function refresh() {
        rev += 1;
        changed.Fire();
    }

    // One name field and one location field per dialog, owned by the host and kept across reloads.
    const projectName = ctx.CreateEditor("");
    const projectLocation = ctx.CreateEditor("");
    const convertName = ctx.CreateEditor("");
    const convertLocation = ctx.CreateEditor("");

    const project = { check: idleCheck(), busy: false, seq: 0, timer: null };
    const converting = { sessionId: "", from: "", check: idleCheck(), busy: false, seq: 0, timer: null };
    // Set while the dialog fills its own fields: their Changed handlers must not validate half-typed state.
    let priming = false;

    // A missing key comes back as the key itself (I18n's last fallback): show a known error instead.
    function errorText(code) {
        const key = "errors." + (typeof code === "string" && code ? code : "network.error");
        const text = t(key);
        return text === key ? t("errors.network.error") : text;
    }

    function settings() {
        try {
            const value = state.settings();
            return value && typeof value === "object" ? value : {};
        } catch (e) {
            return {};
        }
    }

    function rootPath() {
        const value = settings().root;
        return typeof value === "string" ? value : "";
    }

    function look(view) {
        let locale = "";
        try {
            const info = I18n.Locale();
            locale = info && info.id ? info.id : "";
        } catch (e) {
            locale = "";
        }
        return rev + ":" + (view && view.dark === true ? "d" : "l") + ":" + locale;
    }

    // A session is a scratch chat when `workspaces` says so, else by living strictly under the root.
    function isScratch(session) {
        if (!session || typeof session.directory !== "string" || session.directory === "") {
            return false;
        }
        if (workspaces && typeof workspaces.isScratch === "function") {
            try {
                return workspaces.isScratch(session) === true;
            } catch (e) {
                return false;
            }
        }
        const root = rootPath();
        if (root === "") {
            return false;
        }
        try {
            return paths.isInsideRoot(root, session.directory) === true;
        } catch (e) {
            return false;
        }
    }

    function routedSession() {
        try {
            return Sessions.Routed() || null;
        } catch (e) {
            return null;
        }
    }

    function canConvert() {
        return actions.canConvert(routedSession(), rootPath());
    }

    // ---- actions that leave the render -------------------------------------------------------

    function openNew() {
        try {
            task.spawn(async () => {
                try {
                    const res = await workspaces.newScratchChat({});
                    if (res && res.ok === false) {
                        Toast.Error(errorText(res.code));
                        return;
                    }
                    Toast.Info(t("toast.newChat"));
                } catch (e) {
                    Toast.Error(errorText("network.error"));
                }
            });
        } catch (e) {
            Toast.Error(errorText("network.error"));
        }
    }

    function pickInto(editor) {
        task.spawn(async () => {
            let picked = null;
            try {
                picked = await Workspace.PickDirectoryAsync();
            } catch (e) {
                picked = null;
            }
            if (typeof picked !== "string" || picked === "") {
                return;
            }
            editor.SetText(picked);
        });
    }

    function fillDefaultLocation(editor, guard) {
        task.spawn(async () => {
            let fallback = null;
            try {
                fallback = await projects.defaultLocation();
            } catch (e) {
                fallback = null;
            }
            if (typeof fallback !== "string" || fallback === "") {
                return;
            }
            // The user may have typed or picked a folder while this was on its way.
            if (editor.Text().trim() !== "") {
                return;
            }
            // A dialog with a root of its own drops a default it would refuse (Convert).
            if (typeof guard === "function" && guard(fallback) !== true) {
                return;
            }
            editor.SetText(fallback);
        });
    }

    // A saved parent folder that can host a project: valid, and neither the scratch root nor a
    // folder inside it (V2 dialog-model.usableProjectLocation). The root's parent is proposed
    // instead; a root with no parent (a drive or share root) leaves nothing.
    function usableProjectLocation(saved, root) {
        const text = typeof saved === "string" ? saved.trim() : "";
        const base = typeof root === "string" ? root.trim() : "";
        const usable =
            text !== "" &&
            paths.validateDirectory(text).ok &&
            (base === "" || (!paths.samePath(base, text) && !paths.isInsideRoot(base, text)));
        if (usable) {
            return text;
        }
        if (base === "" || !paths.validateDirectory(base).ok) {
            return "";
        }
        const parent = paths.parentPath(base);
        if (parent === "" || paths.samePath(base, parent) || paths.isInsideRoot(base, parent)) {
            return "";
        }
        return parent;
    }

    // The Convert dialog's location seed (V2 dialog-model.projectDialogSeed): the usable parent,
    // unless parent + name would rebuild the root - then the dialog opens empty instead of on a
    // path the flow refuses. `rejected` tells "open empty" apart from "no root-based answer".
    function convertSeed(saved, root, name) {
        const base = typeof root === "string" ? root.trim() : "";
        const location = usableProjectLocation(saved, base);
        if (location === "" || base === "") {
            return { location: location, rejected: false };
        }
        const target = paths.joinPath(location, name);
        if (paths.samePath(base, target) || paths.isInsideRoot(base, target)) {
            return { location: "", rejected: true };
        }
        return { location: location, rejected: false };
    }

    // Fills the Convert dialog's location when it opens empty: the seeded parent first, the
    // projects default when the root gives none, and never a folder the flow would refuse.
    function seedConvertLocation(name) {
        let seed = null;
        try {
            const current = settings();
            seed = convertSeed(current.location, current.root, name);
        } catch (e) {
            seed = null;
        }
        if (seed && seed.location !== "") {
            convertLocation.SetText(seed.location);
            return;
        }
        if (seed && seed.rejected) {
            return;
        }
        fillDefaultLocation(convertLocation, function (candidate) {
            return targetInsideRoot(rootPath(), convertName.Text(), candidate) === null;
        });
    }

    function updateSettings(patch) {
        try {
            state.updateSettings(patch);
        } catch (e) {
            // Fail soft: a store that refuses the write still leaves the dialog usable.
        }
        refresh();
    }

    function changeRoot() {
        task.spawn(async () => {
            let picked = null;
            try {
                picked = await Workspace.PickDirectoryAsync();
            } catch (e) {
                picked = null;
            }
            if (typeof picked !== "string" || picked === "") {
                return;
            }
            updateSettings({ root: picked });
        });
    }

    function revealRoot() {
        const root = rootPath();
        if (root === "") {
            return;
        }
        System.Reveal(root);
    }

    // ---- live validation ---------------------------------------------------------------------

    function checkTargetInto(target, name, location) {
        target.seq += 1;
        const seq = target.seq;
        task.spawn(async () => {
            let res = null;
            try {
                res = await projects.checkTarget({ name: name, location: location });
            } catch (e) {
                res = null;
            }
            if (seq !== target.seq) {
                return;
            }
            if (!res) {
                target.check = { kind: "error", code: "network.error" };
            } else if (res.ok === false) {
                // An empty name is how a dialog opens, not something to flag in red.
                target.check = res.code === "name.empty" ? { kind: "empty" } : { kind: "error", code: res.code };
            } else {
                const value = res.value && typeof res.value === "object" ? res.value : {};
                target.check = value.exists === true
                    ? { kind: "error", code: "name.exists", directory: value.directory }
                    : { kind: "ok", directory: value.directory };
            }
            refresh();
        });
    }

    function scheduleCheck(target, name, location) {
        if (target.timer) {
            try {
                task.cancel(target.timer);
            } catch (e) {
                // Already run; the generation check below covers it.
            }
            target.timer = null;
        }
        // A result still on its way belongs to older text: drop it when it lands.
        target.seq += 1;
        target.check = { kind: "checking" };
        refresh();
        target.timer = task.delay(0.15, () => {
            target.timer = null;
            checkTargetInto(target, name, location);
        });
    }

    // ---- the dialogs' field model (V2 src/ui/dialog-model.ts) --------------------------------

    // The final folder the dialog will make, checked against the scratch root: the root is one
    // project already (its own .git), so a folder at or under it would never become a project of
    // its own. Only Convert carries the root; Start New Project does not apply this check.
    function targetInsideRoot(root, name, location) {
        try {
            const base = typeof root === "string" ? root.trim() : "";
            if (base === "") {
                return null;
            }
            const checked = paths.validateDirectory(location);
            if (!checked.ok) {
                return null;
            }
            const leaf = paths.validateName(name);
            const target = leaf.ok ? paths.joinPath(checked.value, leaf.value) : checked.value;
            return paths.samePath(base, target) || paths.isInsideRoot(base, target)
                ? "convert.sameFolder"
                : null;
        } catch (e) {
            return null;
        }
    }

    // Which code one field shows: a code the dialog received paints only the field
    // `convert.errorField` names; otherwise the field's own text is validated synchronously. An
    // empty field is how a dialog opens, not something to flag in red - the location too.
    function fieldError(field, code, name, location, root) {
        const text = field === "name" ? name : location;
        if (typeof text !== "string" || text.trim() === "") {
            return null;
        }
        if (typeof code === "string" && code !== "" && convertModule.errorField(code) === field) {
            return code;
        }
        if (field === "name") {
            const checked = paths.validateName(text);
            return checked.ok ? null : checked.code;
        }
        const checked = paths.validateDirectory(text);
        if (!checked.ok) {
            return checked.code;
        }
        return targetInsideRoot(root, name, location);
    }

    function previewPath(location, name) {
        const parent = (location || "").trim();
        const leaf = (name || "").trim();
        if (parent === "") {
            return "";
        }
        if (leaf === "") {
            return parent;
        }
        try {
            const joined = paths.joinPath(parent, leaf);
            return typeof joined === "string" ? joined : "";
        } catch (e) {
            return parent;
        }
    }

    // ---- opening -----------------------------------------------------------------------------

    function openStartProject() {
        project.busy = false;
        project.check = idleCheck();
        projectName.SetText("");
        if (projectLocation.Text().trim() === "") {
            fillDefaultLocation(projectLocation);
        }
        Dialog.Open("start-project", {});
        scheduleCheck(project, projectName.Text(), projectLocation.Text());
    }

    // The session a convert dialog is for: the id in `data` (the composer pill passes its own
    // session), else the routed one. A stale id resolves to nothing rather than converting another chat.
    function convertSession(data) {
        const id = data && typeof data.sessionId === "string" ? data.sessionId : "";
        if (id === "") {
            return routedSession();
        }
        try {
            return Sessions.Get(id) || null;
        } catch (e) {
            return null;
        }
    }

    // Fills the convert dialog's fields for one session; the caller schedules the validation.
    function primeConvert(session, from) {
        const directory = typeof from === "string" && from !== "" ? from : session.directory;
        converting.sessionId = session.id;
        converting.from = directory;
        converting.busy = false;
        converting.check = idleCheck();
        convertName.SetText(actions.suggestedName(session, directory));
    }

    function openConvert(sessionId, from) {
        const session = convertSession({ sessionId: sessionId });
        if (!session) {
            return;
        }
        primeConvert(session, from);
        if (convertLocation.Text().trim() === "") {
            seedConvertLocation(convertName.Text());
        }
        Dialog.Open("convert", { sessionId: session.id, from: converting.from });
        scheduleCheck(converting, convertName.Text(), convertLocation.Text());
    }

    function submitProject() {
        if (project.busy) {
            return;
        }
        const name = projectName.Text();
        const location = projectLocation.Text();
        project.busy = true;
        refresh();
        task.spawn(async () => {
            let res = null;
            try {
                res = await projects.create({ name: name, location: location });
            } catch (e) {
                res = null;
            }
            project.busy = false;
            if (!res || res.ok === false) {
                project.check = { kind: "error", code: res && res.code ? res.code : "network.error" };
                refresh();
                return;
            }
            refresh();
            Dialog.Close();
            // The folder and the draft are fine; only the repository is missing.
            if (res.value && res.value.git === false) {
                Toast.Info(t("toast.projectNoGit"));
            }
        });
    }

    function submitConvert() {
        if (converting.busy) {
            return;
        }
        const sessionId = converting.sessionId;
        const name = convertName.Text();
        const location = convertLocation.Text();
        converting.busy = true;
        refresh();
        task.spawn(async () => {
            let planned = null;
            try {
                planned = await convert.plan(sessionId, { name: name, location: location });
            } catch (e) {
                planned = null;
            }
            if (!planned || planned.ok === false) {
                converting.busy = false;
                converting.check = { kind: "error", code: planned && planned.code ? planned.code : "network.error" };
                refresh();
                return;
            }
            let ran = null;
            try {
                ran = await convert.run(planned.value);
            } catch (e) {
                ran = null;
            }
            converting.busy = false;
            if (!ran || ran.ok === false) {
                converting.check = { kind: "error", code: ran && ran.code ? ran.code : "move.failed" };
                refresh();
                return;
            }
            refresh();
            Dialog.Close();
            // One outcome for both origins (convert.js): the root conversation is moved, a chat
            // folder is copied. The copy toast interpolates the name: I18n.T takes args and fills
            // `{{name}}` (types/opencode.d.ts, I18nService.T), and `t` forwards them.
            const outcome = ran.value && typeof ran.value === "object" ? ran.value : {};
            if (outcome.variant === "move") {
                Toast.Info(t("toast.adopted"));
            } else {
                Toast.Info(t("toast.converted", { name: name }));
            }
        });
    }

    // ---- the sidebar action rows -------------------------------------------------------------

    // Two rows in `sidebar.section`, right below the native actions. The host wraps every
    // section slot in `col().key("plugin-sidebar-sections").w_full().mt(10.0).gap(8.0)`
    // (apps/desktop/src/shell/view/sidebar.rs:363), while the native actions are a
    // `col().key("actions").gap(3.0)` (sidebar.rs:359) of 28pt rows; the 10 would leave a wider
    // seam over the last native row than the 3 the native rows keep between them, so the section
    // pulls itself back by the difference (`mt: -7`). Each row is the closest native row: a
    // focusable button row. Label and icon ride the hover group to full text on hover or keyboard
    // focus, as `action_row`'s `group_color(p.text)` does (sidebar.rs:62-91).
    // The shortcut rides the row's end, mounted only while the pointer is over that row: a
    // `ui.keybind` bound to the row's command follows the user's rebinds (the chord is never
    // written here), and no node at rest means no width is reserved - the label keeps the row.
    // `hoveredRow` holds the value and `hovered` is the host signal that asks for the redraw (a
    // signal carries no value itself): `onHover` sets it on enter and clears it on leave.
    const hovered = ctx.CreateSignal();
    let hoveredRow = null;

    function setHovered(id) {
        if (hoveredRow === id) {
            return;
        }
        hoveredRow = id;
        hovered.Fire();
    }

    function navRow(view, key, icon, label, command, onPress) {
        return ui.row(
            Object.assign({}, NAV_ROW, {
                key: key,
                label: label,
                onHover: view.Handler((event) => {
                    if (event && event.entered === true) {
                        setHovered(key);
                    } else if (hoveredRow === key) {
                        setHovered(null);
                    }
                }),
                onPress: view.Handler(() => {
                    onPress();
                }),
            }),
            [
                ui.icon(icon, NAV_ICON),
                ui.text(label, NAV_WORDS),
                hoveredRow === key ? ui.keybind({ command: command }) : null,
            ]
        );
    }

    // No heading, no divider, no extra state: two actions, read as the native rows above them.
    // The host mounts plugin slots without a wrapper, so the section would pop in; `enter` fades
    // it in like a native row's motion, and `layout` glides bounds changes (a sidebar resize) as
    // the native rows do. No `exit`: a removal here is a plugin reload, and a lingering box would
    // leave a hole in the sidebar while it faded.
    function sectionRows(view) {
        return ui.col({ key: "scratch-chat-section", w: "full", gap: 3, mt: -7, enter: "fade", layout: true }, [
            navRow(view, "scratch-chat-new-row", "prompt", t("sidebar.new"), "scratch-chat.new", () => {
                openNew();
            }),
            navRow(view, "scratch-chat-new-project-row", "grid-plus", t("sidebar.newProject"), "scratch-chat.project", () => {
                openStartProject();
            }),
        ]);
    }
    // ---- the settings page -------------------------------------------------------------------

    function settingsPage() {
        const current = settings();
        const root = rootPath();
        let keys = null;
        let convertKeys = null;
        try {
            keys = Commands.Keybind("scratch-chat.new");
            convertKeys = Commands.Keybind("scratch-chat.convert");
        } catch (e) {
            keys = null;
            convertKeys = null;
        }

        const rows = [
            ui.settingsRow(
                {
                    key: "scratch-chat-settings-root",
                    id: "settings-root",
                    title: t("settings.root"),
                    description: root !== "" ? root : t("home.rootPending"),
                },
                ui.row({ key: "scratch-chat-settings-root-actions", gap: 8, align: "center" }, [
                    ui.button({
                        key: "scratch-chat-settings-reveal",
                        text: t("settings.reveal"),
                        variant: "outline",
                        size: "small",
                        disabled: root === "",
                        onPress: () => {
                            revealRoot();
                        },
                    }),
                    ui.button({
                        key: "scratch-chat-settings-change",
                        text: t("settings.change"),
                        variant: "neutral",
                        size: "small",
                        onPress: () => {
                            changeRoot();
                        },
                    }),
                ])
            ),
            ui.settingsRow(
                {
                    key: "scratch-chat-settings-init-git",
                    id: "settings-init-git",
                    title: t("settings.initGit"),
                    description: t("settings.initGit.description"),
                },
                ui.switch({
                    key: "scratch-chat-settings-init-git-switch",
                    label: t("settings.initGit"),
                    checked: current.initGit !== false,
                    onChange: (event) => {
                        updateSettings({ initGit: event.checked === true });
                    },
                })
            ),
            ui.settingsRow(
                {
                    key: "scratch-chat-settings-titlebar-actions",
                    id: "settings-titlebar-actions",
                    title: t("settings.titlebarActions"),
                    description: t("settings.titlebarActions.description"),
                },
                ui.switch({
                    key: "scratch-chat-settings-titlebar-actions-switch",
                    label: t("settings.titlebarActions"),
                    checked: current.showTitlebarActions !== false,
                    onChange: (event) => {
                        updateSettings({ showTitlebarActions: event.checked === true });
                    },
                })
            ),
            ui.settingsRow(
                {
                    key: "scratch-chat-settings-shortcut",
                    id: "settings-shortcut",
                    title: t("settings.shortcut"),
                    description: t("settings.shortcut.description"),
                },
                keys
                    ? ui.keybind({ key: "scratch-chat-settings-keybind", command: "scratch-chat.new", label: t("settings.shortcut") })
                    : ui.text(t("settings.shortcut.unbound"), FIELD_HELP)
            ),
            ui.settingsRow(
                {
                    key: "scratch-chat-settings-convert-shortcut",
                    id: "settings-convert-shortcut",
                    title: t("settings.convertShortcut"),
                    description: t("settings.shortcut.description"),
                },
                convertKeys
                    ? ui.keybind({
                          key: "scratch-chat-settings-convert-keybind",
                          command: "scratch-chat.convert",
                          label: t("settings.convertShortcut"),
                      })
                    : ui.text(t("settings.shortcut.unbound"), FIELD_HELP)
            ),
        ];

        return ui.settingsList({ key: "scratch-chat-settings-list", title: t("settings.title") }, rows);
    }

    // ---- the dialogs -------------------------------------------------------------------------

    // No subtitle: the fields and the primary button say what happens, and a line that restates them
    // is one more thing to read (docs/ARCH.md, "Copy"). Errors and validation stay.
    function dialogShell(key, title, body, footer) {
        return ui.col({ key: key, w: "full", fill: "bg-base" }, [
            ui.dialogHeader({ key: key + "-header", title: title, wrapTitle: false }),
            ui.col({ key: key + "-body", w: "full", px: 16, pt: 4, pb: 8, gap: 20 }, body),
            ui.row({ key: key + "-footer", w: "full", px: 16, py: 12, gap: 8, justify: "end", align: "center" }, footer),
        ]);
    }

    function projectDialog() {
        const name = projectName.Text();
        const location = projectLocation.Text();
        const check = project.check;
        const code = check != null && check.kind === "error" ? check.code : null;
        // The same per-field rule as Convert, without a root: Start New Project has none to avoid.
        const nameError = fieldError("name", code, name, location, "");
        const locationError = fieldError("location", code, name, location, "");
        const failure = code !== null && convertModule.errorField(code) === null ? errorText(code) : null;
        const preview = previewPath(location, name);
        const valid = check != null && check.kind === "ok";

        const nameBody = [
            ui.text(t("dialog.project.name"), FIELD_LABEL),
            ui.field({
                key: "scratch-chat-project-name-field",
                editor: projectName,
                label: t("dialog.project.name"),
                placeholder: t("dialog.project.namePlaceholder"),
                size: "large",
                invalid: nameError !== null,
                w: "full",
                dir: "auto",
            }),
        ];
        if (nameError) {
            nameBody.push(
                ui.text(errorText(nameError), ERROR_LINE, { key: "scratch-chat-project-name-error", role: "alert" })
            );
        }

        const locationBody = [
            ui.text(t("dialog.project.location"), FIELD_LABEL),
            ui.row({ key: "scratch-chat-project-location-row", w: "full", gap: 8, align: "center" }, [
                ui.field({
                    key: "scratch-chat-project-location-field",
                    editor: projectLocation,
                    label: t("dialog.project.location"),
                    placeholder: t("dialog.project.locationPlaceholder"),
                    size: "large",
                    invalid: locationError !== null,
                    grow: 1,
                    shrink: true,
                    minW: 0,
                    dir: "ltr",
                }),
                ui.iconButton({
                    key: "scratch-chat-project-location-pick",
                    icon: "folder",
                    label: t("settings.change"),
                    help: t("settings.change"),
                    onPress: () => {
                        pickInto(projectLocation);
                    },
                }),
            ]),
        ];
        if (locationError) {
            locationBody.push(
                ui.text(errorText(locationError), ERROR_LINE, {
                    key: "scratch-chat-project-location-error",
                    role: "alert",
                })
            );
        }

        const body = [
            ui.col({ key: "scratch-chat-project-name", w: "full", gap: 6 }, nameBody),
            ui.col({ key: "scratch-chat-project-location", w: "full", gap: 6 }, locationBody),
        ];

        if (preview !== "") {
            body.push(
                ui.col({ key: "scratch-chat-project-preview", w: "full", gap: 4 }, [
                    ui.text(t("dialog.project.preview"), FIELD_HELP),
                    ui.text(preview, PATH_PREVIEW),
                ])
            );
        }
        if (failure) {
            body.push(ui.text(failure, ERROR_LINE, { key: "scratch-chat-project-error", role: "alert" }));
        }

        return dialogShell(
            "scratch-chat-start-project",
            t("dialog.project.title"),
            body,
            [
                ui.button({
                    key: "scratch-chat-project-cancel",
                    text: t("dialog.project.cancel"),
                    variant: "neutral",
                    disabled: project.busy,
                    onPress: () => {
                        Dialog.Close();
                    },
                }),
                ui.button({
                    key: "scratch-chat-project-confirm",
                    text: project.busy ? t("common.working") : t("dialog.project.confirm"),
                    variant: "contrast",
                    disabled: !valid,
                    loading: project.busy,
                    onPress: () => {
                        submitProject();
                    },
                }),
            ]
        );
    }

    function convertDialog(data) {
        if (converting.sessionId === "") {
            // Opened straight from `data`, with nothing primed: take the session it names (or the
            // routed one) and validate once the fields are filled.
            const session = convertSession(data);
            if (!session) {
                return null;
            }
            priming = true;
            try {
                primeConvert(session, data && data.from);
            } finally {
                priming = false;
            }
            if (convertLocation.Text().trim() === "") {
                seedConvertLocation(convertName.Text());
            }
            checkTargetInto(converting, convertName.Text(), convertLocation.Text());
        }
        const check = converting.check;
        const code = check != null && check.kind === "error" ? check.code : null;
        const name = convertName.Text();
        const location = convertLocation.Text();
        // Each field answers for itself: a received code paints only the field it names, and the
        // other field still shows its own synchronous validation (both can be red at once).
        const nameError = fieldError("name", code, name, location, "");
        const locationError = fieldError("location", code, name, location, rootPath());
        // A copy or move failure has no field: it stays one dialog-level line.
        const failure = code !== null && convertModule.errorField(code) === null ? errorText(code) : null;
        const preview = previewPath(location, name);
        const rootConflict = targetInsideRoot(rootPath(), name, location) !== null;
        // The disk check still gates the button; a destination at or under the root is refused
        // before it is sent to a flow that would reject it.
        const valid = check != null && check.kind === "ok" && !rootConflict;

        const nameBody = [
            ui.text(t("dialog.convert.name"), FIELD_LABEL),
            ui.field({
                key: "scratch-chat-convert-name-field",
                editor: convertName,
                label: t("dialog.convert.name"),
                placeholder: t("dialog.convert.namePlaceholder"),
                size: "large",
                invalid: nameError !== null,
                w: "full",
                dir: "auto",
            }),
        ];
        if (nameError) {
            nameBody.push(
                ui.text(errorText(nameError), ERROR_LINE, { key: "scratch-chat-convert-name-error", role: "alert" })
            );
        }

        const locationBody = [
            ui.text(t("dialog.convert.location"), FIELD_LABEL),
            ui.row({ key: "scratch-chat-convert-location-row", w: "full", gap: 8, align: "center" }, [
                ui.field({
                    key: "scratch-chat-convert-location-field",
                    editor: convertLocation,
                    label: t("dialog.convert.location"),
                    placeholder: t("dialog.convert.locationPlaceholder"),
                    size: "large",
                    invalid: locationError !== null,
                    grow: 1,
                    shrink: true,
                    minW: 0,
                    dir: "ltr",
                }),
                ui.iconButton({
                    key: "scratch-chat-convert-location-pick",
                    icon: "folder",
                    label: t("settings.change"),
                    help: t("settings.change"),
                    onPress: () => {
                        pickInto(convertLocation);
                    },
                }),
            ]),
        ];
        if (locationError) {
            locationBody.push(
                ui.text(errorText(locationError), ERROR_LINE, {
                    key: "scratch-chat-convert-location-error",
                    role: "alert",
                })
            );
        }

        const body = [
            ui.col({ key: "scratch-chat-convert-from", w: "full", gap: 4 }, [
                ui.text(t("dialog.convert.from"), FIELD_HELP),
                ui.text(converting.from, PATH_PREVIEW),
            ]),
            ui.col({ key: "scratch-chat-convert-name", w: "full", gap: 6 }, nameBody),
            ui.col({ key: "scratch-chat-convert-location", w: "full", gap: 6 }, locationBody),
        ];

        if (preview !== "") {
            body.push(
                ui.col({ key: "scratch-chat-convert-preview", w: "full", gap: 4 }, [
                    ui.text(t("dialog.convert.preview"), FIELD_HELP),
                    ui.text(preview, PATH_PREVIEW),
                ])
            );
        }
        if (failure) {
            body.push(ui.text(failure, ERROR_LINE, { key: "scratch-chat-convert-error", role: "alert" }));
        }

        return dialogShell(
            "scratch-chat-convert",
            t("dialog.convert.title"),
            body,
            [
                ui.button({
                    key: "scratch-chat-convert-cancel",
                    text: t("dialog.convert.cancel"),
                    variant: "neutral",
                    disabled: converting.busy,
                    onPress: () => {
                        Dialog.Close();
                    },
                }),
                ui.button({
                    key: "scratch-chat-convert-confirm",
                    text: converting.busy ? t("common.working") : t("dialog.convert.confirm"),
                    variant: "contrast",
                    disabled: !valid,
                    loading: converting.busy,
                    onPress: () => {
                        submitConvert();
                    },
                }),
            ]
        );
    }

    // ---- registration ------------------------------------------------------------------------

    ctx.AddSlot({
        id: "section",
        at: block.slotAt(block.PLACEMENT),
        order: 10,
        render: (view) => view.Memo("scratch-chat-section", look(view), () => sectionRows(view)),
    });

    // ---- the titlebar pills ------------------------------------------------------------------

    // Two pills at the titlebar's end (horizontal) or the sidebar's foot (vertical), the same
    // entry points as the sidebar rows and their exact handlers. The host draws the pill, so the
    // label is short and `title` carries the full sentence as its accessible name. `show` reads
    // the setting on every call: turning it off in Settings hides the pills without a reload.
    // The shortcut goes into that accessible name only, never the label: the pill would widen,
    // and the vertical titlebar has no room. `Commands.Keybind` gives the user's effective chord
    // already formatted ("Ctrl+Alt+Shift+N"), or null when unbound - then the name stays as is.
    function withShortcut(text, command) {
        let chord = null;
        try {
            chord = Commands.Keybind(command);
        } catch (e) {
            chord = null;
        }
        return typeof chord === "string" && chord !== "" ? text + " (" + chord + ")" : text;
    }

    ctx.AddTitlebarItem({
        id: "new-chat",
        show: () => {
            if (!titlebar.titlebarVisible(settings())) {
                return null;
            }
            return {
                label: t("titlebar.new"),
                title: withShortcut(t("sidebar.new"), "scratch-chat.new"),
                icon: "prompt",
            };
        },
        run: openNew,
    });

    ctx.AddTitlebarItem({
        id: "new-project",
        show: () => {
            if (!titlebar.titlebarVisible(settings())) {
                return null;
            }
            return {
                label: t("titlebar.newProject"),
                title: withShortcut(t("sidebar.newProject"), "scratch-chat.project"),
                icon: "grid-plus",
            };
        },
        run: openStartProject,
    });

    ctx.AddDialog({
        id: "start-project",
        title: t("dialog.project.title"),
        size: "normal",
        render: (view) =>
            view.Memo("scratch-chat-start-project", look(view), () => projectDialog()),
    });

    ctx.AddDialog({
        id: "convert",
        title: t("dialog.convert.title"),
        size: "normal",
        render: (view, props) => {
            const data = props && props.data ? props.data : {};
            const id = typeof data.sessionId === "string" ? data.sessionId : "";
            return view.Memo("scratch-chat-convert", look(view) + ":" + id, () => convertDialog(data));
        },
    });

    // ---- the composer pill -------------------------------------------------------------------

    // Above the input of a scratch conversation: Convert stays one click away without the header's
    // words. The host draws the capsule (a small pill, not a block), so it carries a short label and
    // the full sentence as its accessible name. It shows over a conversation folder inside the root
    // and over the root conversation itself (the unified `canConvert`), and hides while that
    // conversation is busy (its conversion would be queued).
    function pillSession(props) {
        const id = props && typeof props.sessionId === "string" ? props.sessionId : "";
        if (id === "") {
            return null;
        }
        try {
            return Sessions.Get(id) || null;
        } catch (e) {
            return null;
        }
    }

    ctx.AddComposerPill({
        id: "convert-pill",
        order: 5,
        show: (props) => {
            const session = pillSession(props);
            if (!actions.canConvert(session, rootPath())) {
                return null;
            }
            return {
                label: t("pill.convert"),
                icon: "folder-add-left",
                title: t("session.convert"),
            };
        },
        run: (props) => {
            openConvert(props && props.sessionId, props && props.directory);
        },
    });

    ctx.AddSettingsPage({
        id: "scratch-chat-settings",
        title: t("settings.title"),
        description: t("settings.description"),
        icon: "comment",
        entries: [
            { id: "settings-root", title: t("settings.root"), description: t("settings.change"), keywords: "folder root path reveal change" },
            { id: "settings-init-git", title: t("settings.initGit"), keywords: "git repository init vcs" },
            {
                id: "settings-titlebar-actions",
                title: t("settings.titlebarActions"),
                keywords: "titlebar pills actions new project",
            },
            { id: "settings-shortcut", title: t("settings.shortcut"), keywords: "keybind keyboard shortcut hotkey" },
            {
                id: "settings-convert-shortcut",
                title: t("settings.convertShortcut"),
                keywords: "keybind keyboard shortcut hotkey convert project",
            },
        ],
        render: (view) => view.Memo("scratch-chat-settings-page", look(view), () => settingsPage()),
    });

    // ---- redraw wiring -----------------------------------------------------------------------

    function connect(signal, handler) {
        if (!signal || typeof signal.Connect !== "function") {
            return;
        }
        try {
            signal.Connect(handler);
        } catch (e) {
            // A host that refuses the connection still gets correct renders on its own signals.
        }
    }

    connect(Sessions.Changed, () => {
        refresh();
    });
    connect(Sessions.RoutedChanged, () => {
        refresh();
    });
    connect(deps.Changed, () => {
        refresh();
    });
    // A row's hover only asks for a redraw: the section memo's version carries `rev`, so that
    // rebuild is what mounts or unmounts the chip.
    connect(hovered, () => {
        refresh();
    });

    // Typing recalculates the preview at once and the validation 150 ms later (a debounce per field).
    connect(projectName.Changed, () => {
        if (!Dialog.IsOpen("start-project")) {
            return;
        }
        scheduleCheck(project, projectName.Text(), projectLocation.Text());
    });
    connect(projectLocation.Changed, () => {
        if (!Dialog.IsOpen("start-project")) {
            return;
        }
        scheduleCheck(project, projectName.Text(), projectLocation.Text());
    });
    connect(convertName.Changed, () => {
        if (priming || !Dialog.IsOpen("convert")) {
            return;
        }
        scheduleCheck(converting, convertName.Text(), convertLocation.Text());
    });
    connect(convertLocation.Changed, () => {
        if (priming || !Dialog.IsOpen("convert")) {
            return;
        }
        scheduleCheck(converting, convertName.Text(), convertLocation.Text());
    });

    return {
        refresh: refresh,
        openStartProject: openStartProject,
        openConvert: openConvert,
        canConvert: canConvert,
    };
}

module.exports = { createUi: createUi };
