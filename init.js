// Wiring only: services in, modules out. Every rule lives in src/*.js.
const plugin = require("@opencode/plugin");

const paths = require("./src/paths");
const { createFs } = require("./src/fs");
const { createSdk } = require("./src/sdk");
const { createState } = require("./src/state");
const { createWorkspaces } = require("./src/workspaces");
const { createProjects } = require("./src/projects");
const { createConvert } = require("./src/convert");
const { createGroup } = require("./src/group");
const { createUi } = require("./src/ui");
const { register } = require("./src/commands");

// One naming attempt at a time, and none after an attempt settles. `ensureNamed` answers ok in
// every case that needs no more work (renamed now, already carrying the group name, or its id
// already in bookkeeping), so an ok result is final; a failure stays retryable on the next
// session change. A thrown dependency is contained instead of escaping into the host.
function createNamer(group, spawn) {
    const schedule = typeof spawn === "function" ? spawn : (fn) => task.spawn(fn);
    let running = false;
    let settled = false;

    async function run() {
        try {
            const result = await group.ensureNamed();
            if (result && result.ok === true) settled = true;
        } catch (e) {
            // ensureNamed answers Results; a broken dependency must not take the task down.
        } finally {
            running = false;
        }
    }

    return {
        // Claims the flight before scheduling, so a burst of changes queues one attempt.
        attempt() {
            if (running || settled) return;
            running = true;
            try {
                schedule(run);
            } catch (e) {
                // The host refused the task: nothing is in flight, the next change may retry.
                running = false;
            }
        },
        running() {
            return running;
        },
        settled() {
            return settled;
        },
    };
}

module.exports = plugin.defineWindow((ctx) => {
    const Process = ctx.GetService("Process");
    const Server = ctx.GetService("Server");
    const Store = ctx.GetService("Store");
    const Layout = ctx.GetService("Layout");
    const Sessions = ctx.GetService("Sessions");
    const I18n = ctx.GetService("I18n");
    const Contracts = ctx.GetService("Contracts");
    const Commands = ctx.GetService("Commands");
    const App = ctx.GetService("App");

    // The Rune VM exposes no `process`, so paths cannot detect the host on its own.
    // AppService.Platform is "windows" | "macos" | "linux" | "web"; paths normalises it
    // (a "web" build keeps the default rules) and fs accepts the same spelling.
    const platform = App.Platform;
    paths.configurePlatform(platform);

    // One signal for everything the plugin draws: settings, the session list, the group name.
    const Changed = ctx.CreateSignal();
    const t = (key, params) => {
        try {
            return I18n.T(key, params);
        } catch (error) {
            return key;
        }
    };

    const fs = createFs(Process, { platform });
    const sdk = createSdk(Server);
    const state = createState({ Store, Changed });
    const workspaces = createWorkspaces({ sdk, fs, state, Layout, Sessions, now: () => Date.now() });
    const projects = createProjects({ sdk, fs, state, Layout });
    const convert = createConvert({ sdk, fs, state, Sessions });
    const group = createGroup({ sdk, state, workspaces });
    const ui = createUi(ctx, { workspaces, projects, convert, group, state, t, Changed });

    register(ctx, { workspaces, projects, convert, ui, state, t, group });

    // The app half's menubar (app.js) reaches these window-side actions through this contract.
    // Per window: when several windows provide it, the last one wins.
    Contracts.Provide("scratch-chat.actions", {
        newSession: () => {
            Commands.Run("scratch-chat.new");
        },
        startProject: () => {
            ui.openStartProject();
        },
        canConvert: () => ui.canConvert(),
        convert: () => {
            ui.openConvert();
        },
    });

    const namer = createNamer(group);

    // First run: make sure the root exists (and carries its .git), then try to name the group.
    // Both are idempotent, so a reload costs two cheap calls and nothing else.
    task.spawn(async () => {
        const root = await workspaces.ensureRoot();
        if (root && root.ok) {
            namer.attempt();
        }
    });

    // The root's project row only appears with the first session, so the startup attempt can
    // come too early and never retry. Sessions.Changed (the API ui.js already listens to for
    // redraws) is the host's signal for a session appearing: retry while sessions exist. The
    // callback only schedules, and never throws into the host's signal.
    try {
        Sessions.Changed.Connect(() => {
            try {
                if (Sessions.List().length > 0) {
                    namer.attempt();
                }
            } catch (e) {
                // A host without a readable session list keeps the startup attempt only.
            }
        });
    } catch (e) {
        // A host that refuses the connection keeps the startup attempt only.
    }
});

module.exports.createNamer = createNamer;
