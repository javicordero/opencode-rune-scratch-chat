// The app half: runs once per process, whatever the number of windows. It owns the app menubar
// and reaches the window half through the `scratch-chat.actions` contract. The rules live in
// src/menubar.js.

"use strict";

const plugin = require("@opencode/plugin");
const { registerMenubar } = require("./src/menubar");

module.exports = plugin.defineApp((ctx) => {
    const I18n = ctx.GetService("I18n");
    const Contracts = ctx.GetService("Contracts");

    // A missing key comes back as the key itself (I18n's last fallback).
    const t = (key) => {
        try {
            return I18n.T(key);
        } catch (error) {
            return key;
        }
    };

    const actions = Contracts.Use("scratch-chat.actions");

    registerMenubar(ctx, { actions, t });
});
