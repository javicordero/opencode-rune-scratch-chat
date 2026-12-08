// Scratch Chat UI: the sidebar button and list, the Home card, the settings page and the two
// dialogs (Start New Project, Convert to Project). Renders are synchronous and read cached state;
// every write goes through `task.spawn` and comes back as a Result the view translates.

"use strict";

const ui = require("@opencode/ui");
const paths = require("./paths");

// Style objects every render shares, frozen once (the host decodes a frozen object a single time).
const CARD_TITLE = Object.freeze({ size: 13, weight: "semibold", lineHeight: 18, color: "text-strong" });
const CARD_BODY = Object.freeze({ size: 12, weight: "regular", lineHeight: 17, color: "text-weak", wrap: true });
const PATH_LINE = Object.freeze({
    size: 11,
    weight: "regular",
    lineHeight: 16,
    mono: true,
    truncate: true,
    shrink: true,
    minW: 0,
});
const SECTION_HEAD = Object.freeze({
    size: 11,
    weight: "medium",
    lineHeight: 16,
    tracking: 0.2,
    color: "text-weak",
    noWrap: true,
    shrink: true,
    minW: 0,
    grow: 1,
});
const SECTION_EMPTY = Object.freeze({ size: 12, weight: "regular", lineHeight: 17, color: "text-weaker", wrap: true });
const ROW_WORDS = Object.freeze({
    size: 12,
    weight: "regular",
    lineHeight: 18,
    truncate: true,
    shrink: true,
    minW: 0,
    grow: 1,
});
const ROW_ICON = Object.freeze({ size: 14, color: "icon-weak" });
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
const ACTION_WORDS = Object.freeze({
    size: 12,
    weight: "regular",
    lineHeight: 18,
    truncate: true,
    shrink: true,
    minW: 0,
    grow: 1,
});

// A check result the dialogs render: idle, checking, a translated error, an empty start, or valid.
function idleCheck() {
    return { kind: "idle" };
}

function folderName(directory) {
    const parts = String(directory || "").split(/[\\/]+/).filter(function (part) {
        return part.length > 0;
    });
    return parts.length > 0 ? parts[parts.length - 1] : String(directory || "");
}

function createUi(ctx, deps) {
    const t = deps.t;
    const state = deps.state;
    const workspaces = deps.workspaces;
    const projects = deps.projects;
    const convert = deps.convert;

    const Sessions = ctx.GetService("Sessions");
    const Dialog = ctx.GetService("Dialog");
    const Tabs = ctx.GetService("Tabs");
    const System = ctx.GetService("System");
    const Workspace = ctx.GetService("Workspace");
    const Popover = ctx.GetService("Popover");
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

    const project = { git: true, check: idleCheck(), busy: false, seq: 0, timer: null };
    const converting = { sessionId: "", from: "", check: idleCheck(), busy: false, seq: 0, timer: null };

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

    function canConvert() {
        let session = null;
        try {
            session = Sessions.Routed();
        } catch (e) {
            session = null;
        }
        return !!session && !session.busy && isScratch(session);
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

    function fillDefaultLocation(editor) {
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
            editor.SetText(fallback);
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

    function adopt(session) {
        task.spawn(async () => {
            let res = null;
            try {
                res = await workspaces.adopt(session);
            } catch (e) {
                res = null;
            }
            if (!res || res.ok === false) {
                Toast.Error(errorText(res && res.code ? res.code : "move.failed"));
                refresh();
                return;
            }
            Toast.Info(t("toast.adopted"));
            refresh();
        });
    }

    function confirmDelete(session, directory) {
        task.spawn(async () => {
            let yes = false;
            try {
                yes = await Dialog.ConfirmAsync({
                    title: t("dialog.delete.title"),
                    body: t("dialog.delete.body"),
                    confirmLabel: t("common.delete"),
                    cancelLabel: t("common.cancel"),
                    destructive: true,
                });
            } catch (e) {
                Toast.Error(errorText("delete.failed"));
                return;
            }
            if (yes !== true) {
                return;
            }
            let res = null;
            try {
                res = await workspaces.remove(session.id, directory);
            } catch (e) {
                res = null;
            }
            if (!res || res.ok === false) {
                Toast.Error(errorText(res && res.code ? res.code : "delete.failed"));
                refresh();
                return;
            }
            Toast.Info(t("toast.deleted"));
            refresh();
        });
    }

    // ---- live validation ---------------------------------------------------------------------

    function checkTargetInto(target, name, location, git) {
        target.seq += 1;
        const seq = target.seq;
        task.spawn(async () => {
            let res = null;
            try {
                res = await projects.checkTarget({ name: name, location: location, git: git === true });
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

    function scheduleCheck(target, name, location, git) {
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
            checkTargetInto(target, name, location, git);
        });
    }

    function checkText(check) {
        return check && check.kind === "error" && check.code ? errorText(check.code) : null;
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
        const current = settings();
        project.git = current.gitByDefault !== false;
        project.busy = false;
        project.check = idleCheck();
        projectName.SetText("");
        if (projectLocation.Text().trim() === "") {
            fillDefaultLocation(projectLocation);
        }
        Dialog.Open("start-project", {});
        scheduleCheck(project, projectName.Text(), projectLocation.Text(), project.git);
    }

    function openConvert(sessionId, from) {
        let session = null;
        try {
            session = typeof sessionId === "string" && sessionId !== "" ? Sessions.Get(sessionId) : Sessions.Routed();
        } catch (e) {
            session = null;
        }
        if (!session) {
            return;
        }
        const directory = typeof from === "string" && from !== "" ? from : session.directory;
        converting.sessionId = session.id;
        converting.from = directory;
        converting.busy = false;
        converting.check = idleCheck();
        convertName.SetText(folderName(directory));
        if (convertLocation.Text().trim() === "") {
            fillDefaultLocation(convertLocation);
        }
        Dialog.Open("convert", { sessionId: session.id, from: directory });
        scheduleCheck(converting, convertName.Text(), convertLocation.Text(), false);
    }

    function submitProject() {
        if (project.busy) {
            return;
        }
        const name = projectName.Text();
        const location = projectLocation.Text();
        const git = project.git === true;
        project.busy = true;
        refresh();
        task.spawn(async () => {
            let res = null;
            try {
                res = await projects.create({ name: name, location: location, git: git });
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
        });
    }

    // ---- the Home card -----------------------------------------------------------------------

    function homeCard() {
        const root = rootPath();
        const line = root !== "" ? root : t("home.rootPending");
        return ui.frame(
            {
                key: "scratch-chat-home",
                direction: "col",
                w: "full",
                gap: 10,
                pad: 12,
                radius: 8,
                fill: "surface-1",
                border: "border-weak",
            },
            [
                ui.col({ key: "scratch-chat-home-words", w: "full", gap: 2 }, [
                    ui.text(t("home.title"), CARD_TITLE),
                    ui.text(t("home.description"), CARD_BODY),
                ]),
                ui.row({ key: "scratch-chat-home-root", w: "full", gap: 6, align: "center", help: root !== "" ? root : undefined }, [
                    ui.icon("folder", ROW_ICON),
                    ui.text(line, PATH_LINE, { color: root !== "" ? "text-weak" : "text-weaker" }),
                ]),
                ui.row({ key: "scratch-chat-home-actions", w: "full", gap: 8, wrap: true }, [
                    ui.button({
                        key: "scratch-chat-home-new",
                        text: t("command.new.title"),
                        icon: "plus",
                        variant: "contrast",
                        size: "small",
                        onPress: () => {
                            openNew();
                        },
                    }),
                    ui.button({
                        key: "scratch-chat-home-project",
                        text: t("command.project.title"),
                        variant: "outline",
                        size: "small",
                        onPress: () => {
                            openStartProject();
                        },
                    }),
                ]),
            ]
        );
    }

    // ---- the sidebar section -----------------------------------------------------------------

    function scratchRows() {
        let rows = [];
        try {
            rows = workspaces.list() || [];
        } catch (e) {
            rows = [];
        }
        const showActions = settings().showActions !== false;
        let routedId = "";
        try {
            const routed = Sessions.Routed();
            routedId = routed && typeof routed.id === "string" ? routed.id : "";
        } catch (e) {
            routedId = "";
        }

        const children = [
            ui.row({ key: "scratch-chat-head", w: "full", minH: 24, gap: 4, align: "center" }, [
                ui.text(t("section.title"), SECTION_HEAD, { role: "heading" }),
                ui.iconButton({
                    key: "scratch-chat-head-new",
                    icon: "plus",
                    label: t("command.new.title"),
                    help: t("command.new.title"),
                    size: "small",
                    onPress: () => {
                        openNew();
                    },
                }),
            ]),
        ];

        if (rows.length === 0) {
            children.push(
                ui.col({ key: "scratch-chat-empty", w: "full", gap: 4, px: 6, py: 2 }, [
                    ui.text(t("section.empty"), SECTION_EMPTY),
                    ui.row({ key: "scratch-chat-empty-action", w: "full" }, [
                        ui.button({
                            key: "scratch-chat-empty-new",
                            text: t("command.new.title"),
                            icon: "plus",
                            variant: "ghost-muted",
                            size: "small",
                            onPress: () => {
                                openNew();
                            },
                        }),
                    ]),
                ])
            );
            return children;
        }

        for (const row of rows) {
            const session = row.session;
            if (!session || typeof session.id !== "string") {
                continue;
            }
            const id = session.id;
            const label =
                typeof session.title === "string" && session.title.trim() !== ""
                    ? session.title.trim()
                    : folderName(row.directory);
            const current = id === routedId;
            // The whole left side opens the chat; the actions button is its sibling, never nested
            // in the press target, so one press does one thing.
            const line = [
                ui.icon("comment", ROW_ICON),
                ui.text(label, ROW_WORDS, { color: current ? "text-strong" : "text-base" }),
            ];
            const childrenOfRow = [
                ui.row(
                    {
                        key: "scratch-chat-open-" + id,
                        role: "button",
                        label: label,
                        help: row.directory,
                        grow: 1,
                        shrink: true,
                        minW: 0,
                        h: 26,
                        px: 2,
                        gap: 6,
                        align: "center",
                        onPress: () => {
                            Tabs.Open({ sessionId: id });
                        },
                    },
                    line
                ),
            ];
            if (showActions) {
                childrenOfRow.push(
                    ui.iconButton({
                        key: "scratch-chat-actions-" + id,
                        icon: "outline-dots",
                        label: t("section.actions"),
                        help: t("section.actions"),
                        size: "small",
                        onPress: () => {
                            Popover.Open({
                                id: "row-actions",
                                anchorKey: "scratch-chat-row-" + id,
                                side: "right",
                                gap: 4,
                                data: {
                                    sessionId: id,
                                    directory: row.directory,
                                    atRoot: row.atRoot === true,
                                    title: label,
                                },
                            });
                        },
                    })
                );
            }
            children.push(
                ui.row(
                    {
                        key: "scratch-chat-row-" + id,
                        w: "full",
                        minH: 26,
                        px: 4,
                        gap: 2,
                        align: "center",
                        radius: 5,
                        hover: "surface-hover",
                        hoverTransition: "instant",
                    },
                    childrenOfRow
                )
            );
        }
        return children;
    }

    // ---- the row actions flyout --------------------------------------------------------------

    function actionRow(key, icon, label, run, danger) {
        const color = danger === true ? "status-danger" : "text-base";
        return ui.option(
            {
                key: "scratch-chat-action-" + key,
                direction: "row",
                w: "full",
                minH: 30,
                px: 8,
                gap: 8,
                align: "center",
                radius: 5,
                label: label,
                hover: "surface-hover",
                hoverTransition: "instant",
                onPress: run,
            },
            [
                ui.icon(icon, { size: 14, color: danger === true ? "status-danger" : "icon-weak" }),
                ui.text(label, ACTION_WORDS, { color: color }),
            ]
        );
    }

    function rowActionsPopover(props) {
        const data = props && props.data && typeof props.data === "object" ? props.data : {};
        const sessionId = typeof data.sessionId === "string" ? data.sessionId : "";
        let session = null;
        try {
            session = sessionId !== "" ? Sessions.Get(sessionId) : null;
        } catch (e) {
            session = null;
        }
        const directory =
            session && typeof session.directory === "string" && session.directory !== ""
                ? session.directory
                : typeof data.directory === "string"
                  ? data.directory
                  : "";

        if (!session || directory === "") {
            return ui.col(
                { key: "scratch-chat-row-actions", w: 220, pad: 8, gap: 4, fill: "surface-1", radius: 8, shadow: "floating" },
                [ui.text(t("section.empty"), SECTION_EMPTY)]
            );
        }

        const label =
            typeof session.title === "string" && session.title.trim() !== ""
                ? session.title.trim()
                : typeof data.title === "string" && data.title !== ""
                  ? data.title
                  : folderName(directory);

        const items = [
            actionRow("open", "comment", t("section.action.open"), () => {
                Popover.Close();
                Tabs.Open({ sessionId: session.id });
            }),
            actionRow("reveal", "folder", t("section.action.reveal"), () => {
                Popover.Close();
                System.Reveal(directory);
            }),
        ];
        if (!session.busy && isScratch(session)) {
            items.push(
                actionRow("convert", "arrow-up-right", t("section.action.convert"), () => {
                    Popover.Close();
                    openConvert(session.id, directory);
                })
            );
        }
        if (data.atRoot === true) {
            items.push(
                actionRow("adopt", "folder", t("section.action.adopt"), () => {
                    Popover.Close();
                    adopt(session);
                })
            );
        }
        items.push(
            actionRow(
                "delete",
                "outline-trash",
                t("section.action.delete"),
                () => {
                    Popover.Close();
                    confirmDelete(session, directory);
                },
                true
            )
        );

        return ui.col(
            {
                key: "scratch-chat-row-actions",
                w: 220,
                pad: 4,
                gap: 2,
                fill: "surface-1",
                radius: 8,
                shadow: "floating",
                border: "border-weak",
            },
            [
                ui.text(label, { size: 11, weight: "medium", lineHeight: 16, color: "text-weak", truncate: true, px: 8, py: 4 }),
                ui.listbox(
                    {
                        key: "scratch-chat-row-actions-list",
                        label: t("section.actions"),
                        focusGroup: true,
                        w: "full",
                        gap: 2,
                        shrink: true,
                        minH: 0,
                    },
                    items
                ),
            ]
        );
    }

    // ---- the settings page -------------------------------------------------------------------

    function settingsPage() {
        const current = settings();
        const root = rootPath();
        let keys = null;
        try {
            keys = Commands.Keybind("scratch-chat.new");
        } catch (e) {
            keys = null;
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
                    key: "scratch-chat-settings-git",
                    id: "settings-git",
                    title: t("settings.git"),
                    description: t("settings.git.description"),
                },
                ui.switch({
                    key: "scratch-chat-settings-git-switch",
                    label: t("settings.git"),
                    checked: current.gitByDefault !== false,
                    onChange: (event) => {
                        updateSettings({ gitByDefault: event.checked === true });
                    },
                })
            ),
            ui.settingsRow(
                {
                    key: "scratch-chat-settings-actions",
                    id: "settings-show-actions",
                    title: t("settings.showActions"),
                    description: t("settings.showActions.description"),
                },
                ui.switch({
                    key: "scratch-chat-settings-actions-switch",
                    label: t("settings.showActions"),
                    checked: current.showActions !== false,
                    onChange: (event) => {
                        updateSettings({ showActions: event.checked === true });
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
        ];

        return ui.settingsList({ key: "scratch-chat-settings-list", title: t("settings.title") }, rows);
    }

    // ---- the dialogs -------------------------------------------------------------------------

    function dialogShell(key, title, description, body, footer) {
        return ui.col({ key: key, w: "full", fill: "bg-base" }, [
            ui.dialogHeader({ key: key + "-header", title: title, description: description, wrapTitle: false }),
            ui.col({ key: key + "-body", w: "full", px: 16, pt: 4, pb: 8, gap: 20 }, body),
            ui.row({ key: key + "-footer", w: "full", px: 16, py: 12, gap: 8, justify: "end", align: "center" }, footer),
        ]);
    }

    function projectDialog() {
        const name = projectName.Text();
        const location = projectLocation.Text();
        const check = project.check;
        const error = checkText(check);
        const preview = previewPath(location, name);
        const valid = check != null && check.kind === "ok";

        const body = [
            ui.col({ key: "scratch-chat-project-name", w: "full", gap: 6 }, [
                ui.text(t("dialog.project.name"), FIELD_LABEL),
                ui.field({
                    key: "scratch-chat-project-name-field",
                    editor: projectName,
                    label: t("dialog.project.name"),
                    placeholder: t("dialog.project.namePlaceholder"),
                    size: "large",
                    invalid: check != null && check.kind === "error",
                    w: "full",
                    dir: "auto",
                }),
            ]),
            ui.col({ key: "scratch-chat-project-location", w: "full", gap: 6 }, [
                ui.text(t("dialog.project.location"), FIELD_LABEL),
                ui.row({ key: "scratch-chat-project-location-row", w: "full", gap: 8, align: "center" }, [
                    ui.field({
                        key: "scratch-chat-project-location-field",
                        editor: projectLocation,
                        label: t("dialog.project.location"),
                        placeholder: t("dialog.project.locationPlaceholder"),
                        size: "large",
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
            ]),
            ui.row({ key: "scratch-chat-project-git", w: "full", gap: 12, align: "center" }, [
                ui.col({ key: "scratch-chat-project-git-words", grow: 1, shrink: true, minW: 0, gap: 2 }, [
                    ui.text(t("dialog.project.git"), FIELD_LABEL),
                    ui.text(t("dialog.project.git.description"), FIELD_HELP),
                ]),
                ui.switch({
                    key: "scratch-chat-project-git-switch",
                    label: t("dialog.project.git"),
                    checked: project.git === true,
                    onChange: (event) => {
                        project.git = event.checked === true;
                        refresh();
                    },
                }),
            ]),
        ];

        if (preview !== "") {
            body.push(
                ui.col({ key: "scratch-chat-project-preview", w: "full", gap: 4 }, [
                    ui.text(t("dialog.project.preview"), FIELD_HELP),
                    ui.text(preview, PATH_PREVIEW),
                ])
            );
        }
        if (error) {
            body.push(ui.text(error, ERROR_LINE, { key: "scratch-chat-project-error", role: "alert" }));
        }

        return dialogShell(
            "scratch-chat-start-project",
            t("dialog.project.title"),
            t("dialog.project.description"),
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

    function convertDialog() {
        if (converting.sessionId === "") {
            return null;
        }
        const check = converting.check;
        const error = checkText(check);
        // Only a name or location problem paints a field; a copy or move failure is dialog-level.
        const field = convert.errorField(check && check.code);
        const nameError = field === "name" ? error : null;
        const locationError = field === "location" ? error : null;
        const preview = previewPath(convertLocation.Text(), convertName.Text());
        const valid = check != null && check.kind === "ok";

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
            nameBody.push(ui.text(nameError, ERROR_LINE, { key: "scratch-chat-convert-name-error", role: "alert" }));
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
            locationBody.push(ui.text(locationError, ERROR_LINE, { key: "scratch-chat-convert-location-error", role: "alert" }));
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
        if (error && field === null) {
            body.push(ui.text(error, ERROR_LINE, { key: "scratch-chat-convert-error", role: "alert" }));
        }

        return dialogShell(
            "scratch-chat-convert",
            t("dialog.convert.title"),
            t("dialog.convert.description"),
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
        id: "new",
        at: "sidebar.header",
        order: 10,
        render: (view) =>
            view.Memo("scratch-chat-sidebar-new", look(view), () =>
                ui.iconButton({
                    key: "scratch-chat-sidebar-plus",
                    icon: "plus",
                    label: t("sidebar.header.tooltip"),
                    help: t("sidebar.header.tooltip"),
                    size: "small",
                    onPress: view.Handler(() => {
                        openNew();
                    }),
                })
            ),
    });

    ctx.AddSlot({
        id: "home",
        at: "home.main",
        order: 10,
        render: (view) => view.Memo("scratch-chat-home-card", look(view), () => homeCard()),
    });

    ctx.AddSlot({
        id: "chats",
        at: "sidebar.section",
        order: 10,
        render: (view) =>
            view.Memo("scratch-chat-section", look(view), () =>
                ui.col({ key: "scratch-chat-section", w: "full", gap: 2 }, scratchRows())
            ),
    });

    ctx.AddPopover({
        id: "row-actions",
        render: (view, props) => {
            const data = props && props.data && typeof props.data === "object" ? props.data : {};
            const id = typeof data.sessionId === "string" ? data.sessionId : "";
            return view.Memo("scratch-chat-row-actions", look(view) + ":" + id, () => rowActionsPopover(props));
        },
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
        render: (view) => view.Memo("scratch-chat-convert", look(view), () => convertDialog()),
    });

    ctx.AddSettingsPage({
        id: "scratch-chat-settings",
        title: t("settings.title"),
        description: t("settings.description"),
        icon: "comment",
        entries: [
            { id: "settings-root", title: t("settings.root"), description: t("settings.change"), keywords: "folder root path reveal change" },
            { id: "settings-git", title: t("settings.git"), description: t("settings.git.description"), keywords: "git repository init" },
            { id: "settings-show-actions", title: t("settings.showActions"), keywords: "actions rows menu" },
            { id: "settings-shortcut", title: t("settings.shortcut"), keywords: "keybind keyboard shortcut hotkey" },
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

    // Typing recalculates the preview at once and the validation 150 ms later (a debounce per field).
    connect(projectName.Changed, () => {
        if (!Dialog.IsOpen("start-project")) {
            return;
        }
        scheduleCheck(project, projectName.Text(), projectLocation.Text(), project.git);
    });
    connect(projectLocation.Changed, () => {
        if (!Dialog.IsOpen("start-project")) {
            return;
        }
        scheduleCheck(project, projectName.Text(), projectLocation.Text(), project.git);
    });
    connect(convertName.Changed, () => {
        if (!Dialog.IsOpen("convert")) {
            return;
        }
        scheduleCheck(converting, convertName.Text(), convertLocation.Text(), false);
    });
    connect(convertLocation.Changed, () => {
        if (!Dialog.IsOpen("convert")) {
            return;
        }
        scheduleCheck(converting, convertName.Text(), convertLocation.Text(), false);
    });

    return { refresh: refresh, openStartProject: openStartProject, openConvert: openConvert, canConvert: canConvert };
}

module.exports = { createUi: createUi };
