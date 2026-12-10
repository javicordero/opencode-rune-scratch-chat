// Scratch Chat commands: the palette's four entries. Every run is synchronous and hands the work
// to `workspaces` or to the UI module; failures come back as codes the toast translates.

"use strict";

const { KEYBINDS } = require("./keybinds");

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
        bind: KEYBINDS.new,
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
        // Ctrl+Alt+Shift+M off macOS, Cmd+Alt+Shift+M on it: free in the host's keymap (mod+alt+p
        // is DemoPause, mod+alt+b Branch, mod+alt+l Location, mod+alt+o Location select).
        bind: KEYBINDS.project,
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
        // Ctrl+Shift+C off macOS, Cmd+Shift+C on it: mod+alt+c arrives as typed text on Windows
        // (AltGr is Ctrl+Alt), and mod+shift+c is free outside the browser pane (browser.inspect).
        bind: KEYBINDS.convert,
        // Synchronous and cheap: the routed session is inside a scratch root and is not working.
        enabled: () => deps.ui.canConvert(),
        run: () => {
            deps.ui.openConvert();
        },
    });

    ctx.AddCommand({
        id: "settings",
        title: t("command.settings.title"),
        description: t("command.settings.description"),
        group: t("command.group"),
        order: 13,
        run: () => {
            try {
                Layout.OpenSettings("scratch-chat-settings");
            } catch (e) {
                // V2's fail-soft: a settings page that cannot open is a toast, never a throw.
                Toast.Error(errorText("network.error"));
            }
        },
    });
}

module.exports = { register: register };
