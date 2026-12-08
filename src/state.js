// Preferences and retry bookkeeping in two global `Store.Value`s (ARCH §4.5), named in
// `plugin.toml`: `settings` holds what the settings page writes, `bookkeeping` the projects
// already renamed to "Scratch Chats" and the folders a locked delete left behind for a retry.
// The server stays the source of truth for sessions and projects; nothing here reads it.

// The shape `settings()` always answers, whatever the store holds.
const SETTINGS_KEYS = ["root", "gitByDefault", "showActions", "location"];
const SETTINGS_DEFAULT = Object.freeze({ root: null, gitByDefault: true, showActions: true, location: null });

// A locked folder is worth retrying; a list this long is a bug, not a queue. The oldest go first.
const PENDING_DELETES_LIMIT = 100;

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
        gitByDefault: SETTINGS_DEFAULT.gitByDefault,
        showActions: SETTINGS_DEFAULT.showActions,
        location: SETTINGS_DEFAULT.location,
    };
}

function bookkeepingDefault() {
    return { renamed: [], pendingDeletes: [] };
}

// A stored settings object (old, partial or absent) as the complete shape callers rely on.
function readSettings(raw) {
    const source = raw !== null && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const root = source.root;
    const location = source.location;
    return {
        root: typeof root === "string" && root !== "" ? root : null,
        gitByDefault: typeof source.gitByDefault === "boolean" ? source.gitByDefault : SETTINGS_DEFAULT.gitByDefault,
        showActions: typeof source.showActions === "boolean" ? source.showActions : SETTINGS_DEFAULT.showActions,
        location: typeof location === "string" && location !== "" ? location : null,
    };
}

function sameSettings(a, b) {
    return (
        a.root === b.root &&
        a.gitByDefault === b.gitByDefault &&
        a.showActions === b.showActions &&
        a.location === b.location
    );
}

// The string entries of a stored list, dropping anything else.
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

// A stored bookkeeping object as fresh arrays, so callers may mutate what they get back.
function readBookkeeping(raw) {
    const source = raw !== null && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const pending = readStrings(source.pendingDeletes);
    const kept =
        pending.length > PENDING_DELETES_LIMIT ? pending.slice(pending.length - PENDING_DELETES_LIMIT) : pending;
    return {
        renamed: readStrings(source.renamed),
        pendingDeletes: kept,
    };
}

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
        return readSettings(settingsStore.Get());
    }

    // Merges `patch` over what is stored and saves it; a patch that changes nothing writes
    // nothing and fires nothing.
    function updateSettings(patch) {
        const current = readSettings(settingsStore.Get());
        const given = patch !== null && typeof patch === "object" && !Array.isArray(patch) ? patch : {};
        const merged = {};
        for (const key of SETTINGS_KEYS) {
            merged[key] = current[key];
        }
        for (const key of SETTINGS_KEYS) {
            if (given[key] !== undefined) {
                merged[key] = given[key];
            }
        }
        const next = readSettings(merged);
        if (sameSettings(current, next)) {
            return;
        }
        settingsStore.Set(next);
        Changed.Fire();
    }

    // Saves bookkeeping when it really changed; answers whether it wrote.
    function saveBookkeeping(next) {
        const current = readBookkeeping(bookkeepingStore.Get());
        if (sameList(current.renamed, next.renamed) && sameList(current.pendingDeletes, next.pendingDeletes)) {
            return false;
        }
        bookkeepingStore.Set({ renamed: next.renamed, pendingDeletes: next.pendingDeletes });
        return true;
    }

    function renamedProjectIds() {
        return readBookkeeping(bookkeepingStore.Get()).renamed;
    }

    // Idempotent: a project already marked writes nothing.
    function markRenamed(projectId) {
        if (typeof projectId !== "string" || projectId === "") {
            return;
        }
        const next = readBookkeeping(bookkeepingStore.Get());
        if (next.renamed.indexOf(projectId) !== -1) {
            return;
        }
        next.renamed.push(projectId);
        saveBookkeeping(next);
    }

    function pendingDeletes() {
        return readBookkeeping(bookkeepingStore.Get()).pendingDeletes;
    }

    // Newest last; adding a folder already listed moves it to the end rather than duplicating it.
    function addPendingDelete(directory) {
        if (typeof directory !== "string" || directory === "") {
            return;
        }
        const next = readBookkeeping(bookkeepingStore.Get());
        const at = next.pendingDeletes.indexOf(directory);
        if (at !== -1) {
            next.pendingDeletes.splice(at, 1);
        }
        next.pendingDeletes.push(directory);
        while (next.pendingDeletes.length > PENDING_DELETES_LIMIT) {
            next.pendingDeletes.shift();
        }
        saveBookkeeping(next);
    }

    function clearPendingDelete(directory) {
        if (typeof directory !== "string" || directory === "") {
            return;
        }
        const next = readBookkeeping(bookkeepingStore.Get());
        const at = next.pendingDeletes.indexOf(directory);
        if (at === -1) {
            return;
        }
        next.pendingDeletes.splice(at, 1);
        saveBookkeeping(next);
    }

    return {
        settings: settings,
        updateSettings: updateSettings,
        Changed: Changed,
        renamedProjectIds: renamedProjectIds,
        markRenamed: markRenamed,
        pendingDeletes: pendingDeletes,
        addPendingDelete: addPendingDelete,
        clearPendingDelete: clearPendingDelete,
    };
}

module.exports = { createState };
