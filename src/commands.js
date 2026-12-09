// Scratch Chat commands: the palette's six entries. Every run is synchronous and hands the work
// to `workspaces` or to the UI module; failures come back as codes the toast translates.

"use strict";

function register(ctx, deps) {
    const t = deps.t;
    const Toast = ctx.GetService("Toast");
    const Layout = ctx.GetService("Layout");

    // A missing key comes back as the key itself (I18n's last fallback): show a known error instead.
    function errorText(code) {
        const key = "errors." + (typeof code === "string" && code ? code : "network.error");
        const text = t(key);
        return text === key ? t("errors.network.error") : text;
    }

    function newScratchChat() {
        try {
            task.spawn(async () => {
                try {
                    const res = await deps.workspaces.newScratchChat({});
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

    ctx.AddCommand({
        id: "new",
        title: t("command.new.title"),
        description: t("command.new.description"),
        group: t("command.group"),
        order: 10,
        bind: "ctrl+alt+n",
        run: () => {
            newScratchChat();
        },
    });

    ctx.AddCommand({
        id: "project",
        title: t("command.project.title"),
        description: t("command.project.description"),
        group: t("command.group"),
        order: 11,
        run: () => {
            deps.ui.openStartProject();
        },
    });

    ctx.AddCommand({
        id: "convert",
        title: t("command.convert.title"),
        description: t("command.convert.description"),
        group: t("command.group"),
        order: 12,
        // Synchronous and cheap: the routed session is inside a scratch root and is not working.
        enabled: () => deps.ui.canConvert(),
        run: () => {
            deps.ui.openConvert();
        },
    });

    ctx.AddCommand({
        id: "adopt",
        title: t("command.adopt.title"),
        description: t("command.adopt.description"),
        group: t("command.group"),
        order: 14,
        // The settings switch and the routed conversation decide; no row menu to fall back on.
        enabled: () => deps.ui.canAdopt(),
        run: () => {
            deps.ui.openAdopt();
        },
    });

    ctx.AddCommand({
        id: "delete",
        title: t("command.delete.title"),
        description: t("command.delete.description"),
        group: t("command.group"),
        order: 15,
        enabled: () => deps.ui.canDelete(),
        run: () => {
            deps.ui.openDelete();
        },
    });

    ctx.AddCommand({
        id: "settings",
        title: t("command.settings.title"),
        description: t("command.settings.description"),
        group: t("command.group"),
        order: 13,
        run: () => {
            Layout.OpenSettings("scratch-chat-settings");
        },
    });
}

module.exports = { register: register };
