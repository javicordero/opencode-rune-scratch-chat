// The app menubar's three Scratch Chat items. They reach the window half through the
// `scratch-chat.actions` contract, so every action stays the one the sidebar rows and the
// commands already use: nothing is duplicated here.
//
// Keymap: the final chords after Windows' AltGr problem (Ctrl+Alt is AltGr on some layouts):
// mod+alt+shift+n (new), mod+alt+shift+m (project) and mod+shift+c (convert), all in
// src/keybinds.js, which the command side reads too.

"use strict";

const { KEYBINDS } = require("./keybinds");

function registerMenubar(ctx, deps) {
    const actions = deps.actions;
    const t = deps.t;
    const App = ctx.GetService("App");
    const Toast = ctx.GetService("Toast");
    // macOS has the app menu; Windows and Linux draw only File…Help in the ≡ popup
    // (shell/menus/app_menu.rs: "the app menu is macOS's alone"), so their items go in File.
    const menu = App.Platform === "macos" ? "app" : "file";

    // The window half provides it; null while no window is there (the app half runs first).
    function api() {
        try {
            return actions.State() === "active" ? actions.Get() : null;
        } catch (error) {
            return null;
        }
    }

    // Degrades quietly without a contract; a failure inside it shows a short toast, never throws.
    function call(name) {
        try {
            const value = api();
            if (!value || typeof value[name] !== "function") {
                return;
            }
            value[name]();
        } catch (error) {
            try {
                Toast.Error(t("errors.network.error"));
            } catch (ignored) {
                // No window to show it in.
            }
        }
    }

    ctx.AddMenubarItem({
        menu,
        id: "new",
        label: t("sidebar.new"),
        order: 10,
        // The new-session command's shortcut.
        bind: KEYBINDS.new,
        run: () => {
            call("newSession");
        },
    });

    ctx.AddMenubarItem({
        menu,
        id: "project",
        label: t("sidebar.newProject"),
        order: 11,
        bind: KEYBINDS.project,
        run: () => {
            call("startProject");
        },
    });

    ctx.AddMenubarItem({
        menu,
        id: "convert",
        label: t("session.convert"),
        order: 12,
        bind: KEYBINDS.convert,
        // The host calls this when it refreshes or opens the menu: disabled while no window half
        // is there or the routed conversation cannot be converted.
        enabled: () => {
            try {
                const value = api();
                return value !== null && value.canConvert() === true;
            } catch (error) {
                return false;
            }
        },
        run: () => {
            call("convert");
        },
    });
}

module.exports = { registerMenubar };
