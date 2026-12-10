// Preferences and project bookkeeping in two global `Store.Value`s (ARCH §4.5), named in
// `plugin.toml`: `settings` holds what the settings page writes, `bookkeeping` the projects
// already renamed to "Scratch Chats".
// The server stays the source of truth for sessions and projects; nothing here reads it.

// The shape `settings()` always answers, whatever the store holds.
const SETTINGS_KEYS = ["root", "location", "initGit", "showTitlebarActions"];
const SETTINGS_DEFAULT = Object.freeze({ root: null, location: null, initGit: true, showTitlebarActions: false });

// Stands in for `Changed` when the caller passed no signal and no factory: reads still work.
const NO_SIGNAL = {
    Fire: function () {},
    Version: function () {
        return 0;
    },
    Connect: function () {
        return { Connected: false, Disconnect: function () {} };
    },
};

// A fresh default per call: the store keeps its own copy.
function settingsDefault() {
    return {
        root: SETTINGS_DEFAULT.root,
        location: SETTINGS_DEFAULT.location,
        initGit: SETTINGS_DEFAULT.initGit,
        showTitlebarActions: SETTINGS_DEFAULT.showTitlebarActions,
    };
}

function bookkeepingDefault() {
    return { renamed: [] };
}

// A stored settings object (old, partial, absent or of the wrong type) as the complete shape
// callers rely on. Empty strings count as unset, so a cleared field never becomes a root.
function normalizeSettings(raw) {
    const source = raw !== null && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const root = source.root;
    const location = source.location;
    return {
        root: typeof root === "string" && root !== "" ? root : null,
        location: typeof location === "string" && location !== "" ? location : null,
        initGit: typeof source.initGit === "boolean" ? source.initGit : SETTINGS_DEFAULT.initGit,
        showTitlebarActions:
            typeof source.showTitlebarActions === "boolean"
                ? source.showTitlebarActions
                : SETTINGS_DEFAULT.showTitlebarActions,
    };
}

// Rune's name for the same pure read; kept because the store and the ported callers use it.
const readSettings = normalizeSettings;

function sameSettings(a, b) {
    return (
        a.root === b.root &&
        a.location === b.location &&
        a.initGit === b.initGit &&
        a.showTitlebarActions === b.showTitlebarActions
    );
}

// Merges a patch over the current settings. A field the patch leaves undefined keeps its current
// value; the result is normalized again, so a malformed patch value falls back to the base
// defaults rather than to whatever the store happened to hold.
function applySettingsPatch(current, patch) {
    const base = normalizeSettings(current);
    const given = patch !== null && typeof patch === "object" && !Array.isArray(patch) ? patch : {};
    const merged = {};
    for (const key of SETTINGS_KEYS) {
        merged[key] = base[key];
    }
    for (const key of SETTINGS_KEYS) {
        if (given[key] !== undefined) {
            merged[key] = given[key];
        }
    }
    return normalizeSettings(merged);
}

// The string entries of a stored list, dropping anything else (and empty strings).
function readStrings(raw) {
    const out = [];
    if (!Array.isArray(raw)) {
        return out;
    }
    for (const item of raw) {
        if (typeof item === "string" && item !== "") {
            out.push(item);
        }
    }
    return out;
}

// A stored bookkeeping object as a fresh array, so callers may mutate what they get back.
function normalizeBookkeeping(raw) {
    const source = raw !== null && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    return {
        renamed: readStrings(source.renamed),
    };
}

// Rune's name for the same pure read; kept because the store uses it.
const readBookkeeping = normalizeBookkeeping;

function sameList(a, b) {
    if (a.length !== b.length) {
        return false;
    }
    for (let i = 0; i < a.length; i += 1) {
        if (a[i] !== b[i]) {
            return false;
        }
    }
    return true;
}

function sameBookkeeping(a, b) {
    return sameList(a.renamed, b.renamed);
}

// Idempotent: an already marked project (or an empty id) answers the normalized state unchanged.
function addRenamedProject(state, projectId) {
    const current = normalizeBookkeeping(state);
    if (typeof projectId !== "string" || projectId === "" || current.renamed.indexOf(projectId) !== -1) {
        return current;
    }
    return { renamed: current.renamed.concat(projectId) };
}

function createState(deps) {
    const values = deps !== null && typeof deps === "object" ? deps : {};
    const Store = values.Store;
    const settingsStore = Store.Value("settings", settingsDefault());
    const bookkeepingStore = Store.Value("bookkeeping", bookkeepingDefault());
    const Changed =
        values.Changed !== null && typeof values.Changed === "object" && typeof values.Changed.Fire === "function"
            ? values.Changed
            : typeof values.CreateSignal === "function"
              ? values.CreateSignal()
              : NO_SIGNAL;

    // Always the complete shape: a store written by an older version, or cleared, still answers
    // every key. A new object each call, so no caller can write through to the store.
    function settings() {
        return normalizeSettings(settingsStore.Get());
    }

    // Merges `patch` over what is stored and saves it; a patch that changes nothing writes
    // nothing and fires nothing.
    function updateSettings(patch) {
        const current = normalizeSettings(settingsStore.Get());
        const next = applySettingsPatch(current, patch);
        if (sameSettings(current, next)) {
            return;
        }
        settingsStore.Set(next);
        Changed.Fire();
    }

    // Saves bookkeeping when it really changed; answers whether it wrote.
    function saveBookkeeping(next) {
        const current = normalizeBookkeeping(bookkeepingStore.Get());
        if (sameBookkeeping(current, next)) {
            return false;
        }
        bookkeepingStore.Set({ renamed: next.renamed });
        return true;
    }

    function renamedProjectIds() {
        return normalizeBookkeeping(bookkeepingStore.Get()).renamed;
    }

    // Idempotent: a project already marked writes nothing.
    function markRenamed(projectId) {
        saveBookkeeping(addRenamedProject(normalizeBookkeeping(bookkeepingStore.Get()), projectId));
    }

    return {
        settings: settings,
        updateSettings: updateSettings,
        Changed: Changed,
        renamedProjectIds: renamedProjectIds,
        markRenamed: markRenamed,
    };
}

module.exports = {
    createState,
    normalizeSettings,
    readSettings,
    applySettingsPatch,
    sameSettings,
    normalizeBookkeeping,
    sameBookkeeping,
    addRenamedProject,
};
