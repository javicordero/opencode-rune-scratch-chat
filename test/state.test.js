"use strict";

// Pure unit tests for src/state.js: no host, no Store service (a plain fake stands in).

const test = require("node:test");
const assert = require("node:assert/strict");
const {
    createState,
    addRenamedProject,
    applySettingsPatch,
    normalizeBookkeeping,
    normalizeSettings,
    readSettings,
    sameBookkeeping,
    sameSettings,
} = require("../src/state.js");

const SETTINGS_DEFAULT = { root: null, location: null, initGit: true, showTitlebarActions: false };
const BOOKKEEPING_DEFAULT = { renamed: [] };

// --- normalizeSettings -----------------------------------------------------

test("normalizeSettings: nothing stored answers the defaults", () => {
    assert.deepStrictEqual(normalizeSettings(undefined), SETTINGS_DEFAULT);
});

test("normalizeSettings: null and primitives answer the defaults", () => {
    for (const raw of [null, 0, "", "settings", true]) {
        assert.deepStrictEqual(normalizeSettings(raw), SETTINGS_DEFAULT, String(raw));
    }
});

test("normalizeSettings: an array is not an object of settings", () => {
    assert.deepStrictEqual(normalizeSettings(["root"]), SETTINGS_DEFAULT);
});

test("normalizeSettings: a partial object keeps the keys it has and defaults the rest", () => {
    assert.deepStrictEqual(normalizeSettings({ root: "C:/work" }), {
        root: "C:/work",
        location: null,
        initGit: true,
        showTitlebarActions: false,
    });
    assert.deepStrictEqual(normalizeSettings({ location: "C:/work/sub" }), {
        root: null,
        location: "C:/work/sub",
        initGit: true,
        showTitlebarActions: false,
    });
    assert.deepStrictEqual(normalizeSettings({ initGit: false }), {
        root: null,
        location: null,
        initGit: false,
        showTitlebarActions: false,
    });
    assert.deepStrictEqual(normalizeSettings({ showTitlebarActions: true }), {
        root: null,
        location: null,
        initGit: true,
        showTitlebarActions: true,
    });
});

test("normalizeSettings: showTitlebarActions defaults to false", () => {
    assert.equal(normalizeSettings(undefined).showTitlebarActions, false);
    assert.equal(normalizeSettings({}).showTitlebarActions, false);
});

test("normalizeSettings: a non-boolean showTitlebarActions falls back to false", () => {
    for (const raw of ["yes", 0, 1, null, {}, []]) {
        assert.equal(normalizeSettings({ showTitlebarActions: raw }).showTitlebarActions, false, String(raw));
    }
});

test("normalizeSettings: wrong types fall back key by key", () => {
    assert.deepStrictEqual(
        normalizeSettings({ root: 42, location: {}, initGit: "yes", showTitlebarActions: "yes" }),
        SETTINGS_DEFAULT
    );
});

test("normalizeSettings: empty strings count as unset", () => {
    assert.deepStrictEqual(normalizeSettings({ root: "", location: "" }), SETTINGS_DEFAULT);
});

test("normalizeSettings: extra keys are dropped and the result is a fresh object", () => {
    const raw = { root: "C:/work", location: "C:/work/sub", initGit: false, showTitlebarActions: true, legacy: 1 };
    const first = normalizeSettings(raw);
    assert.deepStrictEqual(first, {
        root: "C:/work",
        location: "C:/work/sub",
        initGit: false,
        showTitlebarActions: true,
    });
    assert.notStrictEqual(normalizeSettings(raw), first);
});

test("readSettings is the same pure read as normalizeSettings", () => {
    assert.strictEqual(readSettings, normalizeSettings);
});

// --- applySettingsPatch ----------------------------------------------------

const base = { root: "C:/work", location: null, initGit: true, showTitlebarActions: false };

test("applySettingsPatch: undefined fields keep their current value", () => {
    assert.deepStrictEqual(applySettingsPatch(base, { root: undefined }), base);
    assert.deepStrictEqual(applySettingsPatch(base, {}), base);
    assert.deepStrictEqual(applySettingsPatch(base, null), base);
});

test("applySettingsPatch: given fields replace their current value", () => {
    assert.deepStrictEqual(applySettingsPatch(base, { location: "C:/work/sub" }), {
        root: "C:/work",
        location: "C:/work/sub",
        initGit: true,
        showTitlebarActions: false,
    });
    assert.deepStrictEqual(applySettingsPatch(base, { root: null }), { ...base, root: null });
    assert.deepStrictEqual(applySettingsPatch(base, { initGit: false }), { ...base, initGit: false });
    assert.deepStrictEqual(applySettingsPatch(base, { showTitlebarActions: true }), {
        ...base,
        showTitlebarActions: true,
    });
});

test("applySettingsPatch: an empty patch value normalizes to unset rather than to the stored text", () => {
    assert.deepStrictEqual(applySettingsPatch(base, { root: "" }), { ...base, root: null });
});

test("applySettingsPatch: a malformed patch value falls back to the default for that key", () => {
    assert.deepStrictEqual(applySettingsPatch(base, { root: 42, initGit: "yes" }), {
        root: null,
        location: null,
        initGit: true,
        showTitlebarActions: false,
    });
});

test("applySettingsPatch: a non-boolean showTitlebarActions falls back to the default, not the current value", () => {
    const current = { ...base, showTitlebarActions: true };
    assert.deepStrictEqual(applySettingsPatch(current, { showTitlebarActions: "yes" }), base);
});

test("applySettingsPatch: the result is complete even when the current value was partial at runtime", () => {
    assert.deepStrictEqual(applySettingsPatch({ root: "C:/work" }, { location: "C:/work/sub" }), {
        root: "C:/work",
        location: "C:/work/sub",
        initGit: true,
        showTitlebarActions: false,
    });
});

// --- sameSettings ----------------------------------------------------------

test("sameSettings: compares every key, showTitlebarActions included", () => {
    assert.equal(sameSettings(base, { ...base }), true);
    assert.equal(sameSettings(base, { ...base, root: null }), false);
    assert.equal(sameSettings(base, { ...base, location: "C:/work/sub" }), false);
    assert.equal(sameSettings(base, { ...base, initGit: false }), false);
    assert.equal(sameSettings(base, { ...base, showTitlebarActions: true }), false);
});

// --- bookkeeping -----------------------------------------------------------

test("normalizeBookkeeping: nothing stored answers a fresh empty list", () => {
    assert.deepStrictEqual(normalizeBookkeeping(undefined), BOOKKEEPING_DEFAULT);
    assert.deepStrictEqual(normalizeBookkeeping(null), BOOKKEEPING_DEFAULT);
    assert.deepStrictEqual(normalizeBookkeeping(["x"]), BOOKKEEPING_DEFAULT);
    assert.deepStrictEqual(normalizeBookkeeping("x"), BOOKKEEPING_DEFAULT);
});

test("normalizeBookkeeping: keeps only non-empty strings", () => {
    assert.deepStrictEqual(normalizeBookkeeping({ renamed: ["p1", "", 3, "p2", null] }), {
        renamed: ["p1", "p2"],
    });
});

test("normalizeBookkeeping: extra keys are dropped", () => {
    assert.deepStrictEqual(normalizeBookkeeping({ renamed: ["p1"], legacy: ["d1"] }), { renamed: ["p1"] });
});

test("addRenamedProject: marks once and ignores an already marked or empty id", () => {
    const once = addRenamedProject(BOOKKEEPING_DEFAULT, "p1");
    assert.deepStrictEqual(once.renamed, ["p1"]);
    assert.deepStrictEqual(addRenamedProject(once, "p1").renamed, ["p1"]);
    assert.deepStrictEqual(addRenamedProject(BOOKKEEPING_DEFAULT, "").renamed, []);
    assert.deepStrictEqual(addRenamedProject(BOOKKEEPING_DEFAULT, null).renamed, []);
});

test("pure helpers never mutate the state they receive", () => {
    const empty = { renamed: [] };
    const once = addRenamedProject(empty, "p1");
    addRenamedProject(once, "p2");
    assert.deepStrictEqual(empty, { renamed: [] });
    assert.deepStrictEqual(once, { renamed: ["p1"] });
});

test("sameBookkeeping: compares the list in order", () => {
    assert.equal(sameBookkeeping({ renamed: ["p1"] }, { renamed: ["p1"] }), true);
    assert.equal(sameBookkeeping({ renamed: ["p1"] }, { renamed: ["p1", "p2"] }), false);
    assert.equal(sameBookkeeping({ renamed: ["p1", "p2"] }, { renamed: ["p2", "p1"] }), false);
    assert.equal(sameBookkeeping({ renamed: [] }, { renamed: ["p1"] }), false);
});

// --- createState -----------------------------------------------------------

function fakeStore() {
    const values = new Map();
    return {
        Value(name, initial) {
            values.set(name, initial);
            return {
                Get() {
                    return values.get(name);
                },
                Set(value) {
                    values.set(name, value);
                },
            };
        },
    };
}

function testState() {
    let fired = 0;
    const state = createState({
        Store: fakeStore(),
        Changed: {
            Fire() {
                fired += 1;
            },
        },
    });
    return { state, fired: () => fired };
}

test("createState: settings starts complete, initGit included", () => {
    const { state } = testState();
    assert.deepStrictEqual(state.settings(), SETTINGS_DEFAULT);
});

test("createState: updateSettings writes once and fires Changed", () => {
    const { state, fired } = testState();
    state.updateSettings({ initGit: false });
    assert.equal(state.settings().initGit, false);
    assert.equal(fired(), 1);
    state.updateSettings({ initGit: false });
    assert.equal(fired(), 1, "a patch that changes nothing fires nothing");
    state.updateSettings({ root: "C:/work" });
    assert.deepStrictEqual(state.settings(), {
        root: "C:/work",
        location: null,
        initGit: false,
        showTitlebarActions: false,
    });
    assert.equal(fired(), 2);
});

test("createState: showTitlebarActions starts false and a true patch fires Changed once", () => {
    const { state, fired } = testState();
    assert.equal(state.settings().showTitlebarActions, false);
    state.updateSettings({ showTitlebarActions: true });
    assert.equal(state.settings().showTitlebarActions, true);
    assert.equal(fired(), 1);
    state.updateSettings({ showTitlebarActions: true });
    assert.equal(fired(), 1, "a patch that changes nothing fires nothing");
});

test("createState: updateSettings treats an empty string as unset", () => {
    const { state } = testState();
    state.updateSettings({ root: "C:/work" });
    state.updateSettings({ root: "" });
    assert.equal(state.settings().root, null);
});

test("createState: markRenamed is idempotent", () => {
    const { state } = testState();
    state.markRenamed("p1");
    state.markRenamed("p1");
    assert.deepStrictEqual(state.renamedProjectIds(), ["p1"]);
});
