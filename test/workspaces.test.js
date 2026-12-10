"use strict";

// Ports of V2's test/workspaces.test.ts cases that map to Rune's workspaces flow: root
// resolution (default vs configured, persistence, git init) and single-flight.
// The fs, state and Sessions are in-memory doubles: no host, no disk.

const assert = require("node:assert/strict");
const { test } = require("node:test");

const { createWorkspaces } = require("../src/workspaces.js");
const { joinPath } = require("../src/paths.js");

const BASE = "C:\\Users\\someone\\AppData\\Local";
const STAMP = Date.UTC(2026, 11, 8, 10, 0, 0);
const ROOT = joinPath(BASE, "Scratch Chat");

// ---- doubles ---------------------------------------------------------------------------------

function makeFs(init) {
  const state = Object.assign(
    {
      base: BASE,
      existing: new Set(),
      deny: new Set(),
      mkdirs: [],
      gitInits: [],
      gitInitOk: true,
      // When set, isGitRepo answers this instead of reading <dir>\\.git (an ancestor repo).
      isGitRepo: null,
      // When set, mkdirs waits on it so a test can hold a root check in flight.
      gate: null,
    },
    init || {},
  );
  const fs = {
    localAppData: async function () {
      return state.base;
    },
    exists: async function (target) {
      return state.existing.has(target);
    },
    mkdirs: async function (target) {
      state.mkdirs.push(target);
      if (state.gate) await state.gate;
      if (state.deny.has(target)) {
        return { ok: false, code: "path.notWritable", detail: "access denied" };
      }
      state.existing.add(target);
      return { ok: true, value: undefined };
    },
    gitInit: async function (target) {
      state.gitInits.push(target);
      if (!state.gitInitOk) {
        return { ok: false, code: "git.failed", detail: "git init failed" };
      }
      state.existing.add(joinPath(target, ".git"));
      return { ok: true, value: undefined };
    },
    isGitRepo: async function (target) {
      if (state.isGitRepo !== null) return state.isGitRepo;
      return state.existing.has(joinPath(target, ".git"));
    },
  };
  return { fs, state };
}

function makeSettings(root) {
  const state = { root: root, location: null, initGit: true };
  const updates = [];
  const port = {
    settings: function () {
      return state;
    },
    updateSettings: function (patch) {
      updates.push(patch);
      Object.assign(state, patch);
    },
  };
  return { port, state, updates };
}

function makeSessions(rows) {
  const list = rows || [];
  return {
    Get: function (id) {
      for (const row of list) {
        if (row && row.id === id) return row;
      }
      return undefined;
    },
    List: function () {
      return list;
    },
  };
}

function make(overrides) {
  const opts = overrides || {};
  const fsDouble = makeFs(opts.fsState);
  const settings = makeSettings(opts.root === undefined ? null : opts.root);
  const sessions = makeSessions(opts.rows || []);
  const workspaces = createWorkspaces({
    fs: fsDouble.fs,
    state: settings.port,
    Sessions: sessions,
    now: function () {
      return STAMP;
    },
  });
  return { workspaces: workspaces, fsState: fsDouble.state, settings: settings };
}

function expectCode(result, expected) {
  assert.ok(result, "no Result returned");
  assert.strictEqual(result.ok, false, "expected a failure, got " + JSON.stringify(result));
  assert.strictEqual(result.code, expected);
}

// ---- ensureRoot ------------------------------------------------------------------------------

test("ensureRoot: default root under localAppData, persisted, created and git-initialized", async () => {
  const { workspaces, fsState, settings } = make();

  const ensured = await workspaces.ensureRoot();
  assert.ok(ensured.ok, "expected ok, got " + JSON.stringify(ensured));
  if (!ensured.ok) return;
  assert.strictEqual(ensured.value.root, ROOT);
  assert.strictEqual(ensured.value.created, true);
  assert.strictEqual(ensured.value.git, true);
  assert.strictEqual(settings.state.root, ROOT, "the default root was not persisted");
  assert.deepStrictEqual(settings.updates, [{ root: ROOT }]);
  assert.deepStrictEqual(fsState.mkdirs, [ROOT]);
  assert.deepStrictEqual(fsState.gitInits, [ROOT]);
});

test("ensureRoot: a configured root wins and is not persisted again", async () => {
  const root = joinPath(joinPath(BASE, "Elsewhere"), "Chats");
  const { workspaces, fsState, settings } = make({ root: root, fsState: { existing: new Set([root]) } });

  const ensured = await workspaces.ensureRoot();
  assert.ok(ensured.ok, "expected ok, got " + JSON.stringify(ensured));
  if (!ensured.ok) return;
  assert.strictEqual(ensured.value.root, root);
  assert.strictEqual(ensured.value.created, false);
  assert.deepStrictEqual(settings.updates, []);
  assert.deepStrictEqual(fsState.mkdirs, [root]);
});

test("ensureRoot: an existing .git is never re-initialized (root inside another repo)", async () => {
  const git = joinPath(ROOT, ".git");
  const { workspaces, fsState } = make({ root: ROOT, fsState: { existing: new Set([ROOT, git]) } });

  const ensured = await workspaces.ensureRoot();
  assert.ok(ensured.ok, "expected ok, got " + JSON.stringify(ensured));
  if (!ensured.ok) return;
  assert.strictEqual(ensured.value.git, true);
  assert.deepStrictEqual(fsState.gitInits, [], "git init was retried over an existing repo");
});

test("ensureRoot: an ancestor repository does not count; <root>\\.git decides", async () => {
  const { workspaces, fsState } = make({
    root: ROOT,
    fsState: { existing: new Set([ROOT]), isGitRepo: true },
  });

  const ensured = await workspaces.ensureRoot();
  assert.ok(ensured.ok, "expected ok, got " + JSON.stringify(ensured));
  assert.deepStrictEqual(fsState.gitInits, [ROOT], "an ancestor repo left the root without its own");
});

test("ensureRoot: without a root and without localAppData it reports root.unavailable", async () => {
  const { workspaces, fsState } = make({ fsState: { base: "" } });
  expectCode(await workspaces.ensureRoot(), "root.unavailable");
  assert.deepStrictEqual(fsState.mkdirs, []);
});

test("ensureRoot: a denied mkdir is path.notWritable", async () => {
  const { workspaces } = make({ fsState: { deny: new Set([ROOT]) } });
  expectCode(await workspaces.ensureRoot(), "path.notWritable");
});

test("ensureRoot: a failed git init is git.failed with the root as detail", async () => {
  const { workspaces } = make({ fsState: { gitInitOk: false } });
  const ensured = await workspaces.ensureRoot();
  expectCode(ensured, "git.failed");
  assert.strictEqual(ensured.detail, ROOT);
});

test("ensureRoot: a denied default mkdir is not persisted, and a retry persists it once", async () => {
  const { workspaces, fsState, settings } = make({ fsState: { deny: new Set([ROOT]) } });

  expectCode(await workspaces.ensureRoot(), "path.notWritable");
  assert.deepStrictEqual(settings.updates, [], "the default root was persisted before it existed");

  fsState.deny.delete(ROOT);
  const retried = await workspaces.ensureRoot();
  assert.ok(retried.ok, "expected ok, got " + JSON.stringify(retried));
  assert.deepStrictEqual(settings.updates, [{ root: ROOT }]);
});

test("ensureRoot: an explicit missing root is created on first use and never persisted", async () => {
  const root = joinPath(joinPath(BASE, "Elsewhere"), "Chats");
  const { workspaces, fsState, settings } = make({ root: root });

  const ensured = await workspaces.ensureRoot();
  assert.ok(ensured.ok, "expected ok, got " + JSON.stringify(ensured));
  if (!ensured.ok) return;
  assert.strictEqual(ensured.value.root, root);
  assert.strictEqual(ensured.value.created, true);
  assert.deepStrictEqual(fsState.mkdirs, [root]);
  assert.deepStrictEqual(fsState.gitInits, [root]);
  assert.deepStrictEqual(settings.updates, []);
});

test("ensureRoot: an explicit root that cannot be created fails with its code and path", async () => {
  const root = joinPath(BASE, "Elsewhere");
  const { workspaces } = make({ root: root, fsState: { deny: new Set([root]) } });

  const ensured = await workspaces.ensureRoot();
  assert.strictEqual(ensured.ok, false);
  if (ensured.ok) return;
  assert.strictEqual(ensured.code, "path.notWritable");
  assert.strictEqual(ensured.detail, root);
});

test("ensureRoot: concurrent calls share one run, so git init happens once", async () => {
  let release = function () {};
  const gate = new Promise(function (resolve) {
    release = resolve;
  });
  const { workspaces, fsState } = make({ fsState: { gate: gate } });

  const first = workspaces.ensureRoot();
  const second = workspaces.ensureRoot();
  assert.strictEqual(second, first, "the second call did not join the run in flight");

  release();
  const both = await Promise.all([first, second]);
  assert.ok(both[0].ok && both[1].ok, "both callers should see the same success");
  assert.deepStrictEqual(fsState.mkdirs, [ROOT]);
  assert.deepStrictEqual(fsState.gitInits, [ROOT], "git init ran twice on the same root");

  // Once settled the slot is free: a later call runs again (the root exists, so git is not retried).
  const later = await workspaces.ensureRoot();
  assert.ok(later.ok);
  assert.deepStrictEqual(fsState.mkdirs, [ROOT, ROOT]);
  assert.deepStrictEqual(fsState.gitInits, [ROOT]);
});
