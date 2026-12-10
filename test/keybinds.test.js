"use strict";

// The keybinds contract: src/keybinds.js is the single source of the chords, and both registries
// hand the host exactly those values. No host and no disk: a fake ctx records the specs.

const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { KEYBINDS } = require("../src/keybinds.js");
const { register } = require("../src/commands.js");
const { registerMenubar } = require("../src/menubar.js");

const CHORDS = {
    new: "mod+alt+shift+n",
    project: "mod+alt+shift+m",
    convert: "mod+shift+c",
};

// The palette's four commands, each with the bind it must carry (undefined: no bind at all).
const COMMAND_BINDS = {
    new: CHORDS.new,
    project: CHORDS.project,
    convert: CHORDS.convert,
    settings: undefined,
};

// The menubar's three items: Adopt and Delete never had one.
const MENUBAR_IDS = ["convert", "new", "project"];

function services(overrides) {
    const map = Object.assign(
        {
            Toast: { Error: function () {}, Info: function () {} },
            Layout: { OpenSettings: function () {} },
            App: { Platform: "windows" },
        },
        overrides
    );
    return function (name) {
        return map[name];
    };
}

function registerCommands(overrides) {
    const added = [];
    const ctx = {
        GetService: services(overrides),
        AddCommand: function (command) {
            added.push(command);
        },
    };
    register(ctx, {
        t: function (key) {
            return key;
        },
        workspaces: {},
        projects: {},
        convert: {},
        state: {},
        group: {},
        ui: {
            openStartProject: function () {},
            openConvert: function () {},
            canConvert: function () {
                return false;
            },
        },
    });
    return added;
}

function registerMenubarSpecs(overrides) {
    const added = [];
    const ctx = {
        GetService: services(overrides),
        AddMenubarItem: function (item) {
            added.push(item);
        },
    };
    registerMenubar(ctx, {
        t: function (key) {
            return key;
        },
        actions: {
            State: function () {
                return "inactive";
            },
            Get: function () {
                return null;
            },
        },
    });
    return added;
}

test("the three chords keep Rune's values", function () {
    for (const id of Object.keys(CHORDS)) {
        assert.strictEqual(KEYBINDS[id], CHORDS[id], id);
    }
});

test("the keybind map carries only the surviving commands", function () {
    assert.deepStrictEqual(Object.keys(KEYBINDS).sort(), ["convert", "new", "project", "settings"]);
    assert.ok(!("adopt" in KEYBINDS), "adopt is gone");
    assert.ok(!("delete" in KEYBINDS), "delete is gone");
    assert.strictEqual(KEYBINDS.settings, null);
});

test("the object is frozen", function () {
    assert.ok(Object.isFrozen(KEYBINDS));
    assert.throws(function () {
        KEYBINDS.new = "mod+shift+x";
    }, TypeError);
    assert.strictEqual(KEYBINDS.new, CHORDS.new);
});

test("commands.js registers exactly the shared chords", function () {
    const added = registerCommands();
    assert.deepStrictEqual(added.map((c) => c.id).sort(), Object.keys(COMMAND_BINDS).sort());
    assert.ok(
        !added.some((c) => c.id === "adopt" || c.id === "delete"),
        "adopt and delete are not registered"
    );
    for (const command of added) {
        if (COMMAND_BINDS[command.id] === undefined) {
            assert.ok(!("bind" in command), command.id + " carries no bind");
        } else {
            assert.strictEqual(command.bind, COMMAND_BINDS[command.id], command.id);
        }
    }
});

test("menubar.js registers exactly the shared chords", function () {
    const added = registerMenubarSpecs();
    assert.deepStrictEqual(added.map((i) => i.id).sort(), MENUBAR_IDS);
    for (const item of added) {
        assert.strictEqual(item.bind, CHORDS[item.id], item.id);
    }
});

test("neither registry keeps a bind literal of its own", function () {
    const root = path.join(__dirname, "..", "src");
    const chords = Object.values(CHORDS);
    for (const file of ["commands.js", "menubar.js"]) {
        const text = fs.readFileSync(path.join(root, file), "utf8");
        for (const match of text.matchAll(/bind:\s*"([^"]+)"/g)) {
            assert.ok(chords.indexOf(match[1]) === -1, file + " repeats " + match[1]);
        }
    }
});

test("a settings page that fails to open is a toast, never a throw", function () {
    const errors = [];
    const added = registerCommands({
        Toast: {
            Error: function (title, description) {
                errors.push([title, description]);
            },
            Info: function () {},
        },
        Layout: {
            OpenSettings: function () {
                throw new Error("no page");
            },
        },
    });
    const settings = added.find((c) => c.id === "settings");
    assert.doesNotThrow(function () {
        settings.run();
    });
    assert.strictEqual(errors.length, 1);
    assert.strictEqual(errors[0][0], "errors.network.error");
});
