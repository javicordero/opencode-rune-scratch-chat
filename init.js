// Wiring only: services in, modules out. Every rule lives in src/*.js.
const plugin = require("@opencode/plugin");

const { createFs } = require("./src/fs");
const { createSdk } = require("./src/sdk");
const { createState } = require("./src/state");
const { createWorkspaces } = require("./src/workspaces");
const { createProjects } = require("./src/projects");
const { createConvert } = require("./src/convert");
const { createGroup } = require("./src/group");
const { createUi } = require("./src/ui");
const { register } = require("./src/commands");

module.exports = plugin.defineWindow((ctx) => {
    const Process = ctx.GetService("Process");
    const Server = ctx.GetService("Server");
    const Store = ctx.GetService("Store");
    const Layout = ctx.GetService("Layout");
    const Sessions = ctx.GetService("Sessions");
    const I18n = ctx.GetService("I18n");

    // One signal for everything the plugin draws: settings, the session list, the group name.
    const Changed = ctx.CreateSignal();
    const t = (key, params) => {
        try {
            return I18n.T(key, params);
        } catch (error) {
            return key;
        }
    };

    const fs = createFs(Process);
    const sdk = createSdk(Server);
    const state = createState({ Store, Changed });
    const workspaces = createWorkspaces({ sdk, fs, state, Layout, Sessions, now: () => Date.now() });
    const projects = createProjects({ sdk, fs, state, Layout });
    const convert = createConvert({ sdk, fs, state, Sessions });
    const group = createGroup({ sdk, state, workspaces });
    const ui = createUi(ctx, { workspaces, projects, convert, group, state, t, Changed });

    register(ctx, { workspaces, projects, convert, ui, state, t, group });

    // First run: make sure the root exists (and carries its .git), then name the group once.
    // Both are idempotent, so a reload costs two cheap calls and nothing else.
    task.spawn(async () => {
        const root = await workspaces.ensureRoot();
        if (root && root.ok) {
            await group.ensureNamed();
        }
    });
});
