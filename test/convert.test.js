"use strict";

// Unit tests for Convert to Project: the destination policy, the target checks, rollback rules,
// the wire payload of a move and which dialog field an error belongs to. In-memory doubles for
// fs, sessions and the sdk: no host, no real filesystem.

const assert = require("node:assert/strict");
const { test } = require("node:test");

const { createConvert, errorField } = require("../src/convert.js");
const { createSdk } = require("../src/sdk.js");
// This in-memory fixture uses drive letters and backslashes on every host.
const { configurePlatform, joinPath, parentPath } = require("../src/paths.js");
configurePlatform("windows");

const ROOT = "C:\\Scratch Root";
const FROM = joinPath(ROOT, "2026-12-08-chat");
const OUT = "C:\\Out";
const TO = joinPath(OUT, "2026-12-08-chat");
const SESSION = { id: "ses_convert", directory: FROM, busy: false };

// In-memory fs double shaped like src/fs.js: booleans for the queries, Results for the actions.
function makeFs(init = {}) {
  const state = {
    existing: new Set([ROOT, FROM, OUT]),
    // Paths that exist but are not empty directories (folders with entries).
    nonEmpty: new Set(),
    // Paths that read as files, so isDirectory answers false.
    files: new Set(),
    // Make copyTree leave a file instead of a directory at the destination.
    copyAsFile: false,
    copyTree: [],
    mkdirs: [],
    removed: [],
    copyOk: true,
    gitOk: true,
    gitThrows: false,
    gitInits: [],
    ...init,
  };
  const fs = {
    exists: async (target) => state.existing.has(target),
    isDirectory: async (target) => !state.files.has(target),
    isEmpty: async (target) => state.existing.has(target) && !state.nonEmpty.has(target),
    mkdirs: async (target) => {
      state.mkdirs.push(target);
      state.existing.add(target);
      return { ok: true, value: undefined };
    },
    copyTree: async (from, to) => {
      state.copyTree.push([from, to]);
      if (!state.copyOk) return { ok: false, code: "copy.failed", detail: "robocopy exit 8" };
      state.existing.add(to);
      if (state.copyAsFile) state.files.add(to);
      return { ok: true, value: undefined };
    },
    removeTree: async (target) => {
      state.removed.push(target);
      state.existing.delete(target);
      state.files.delete(target);
      return { ok: true, value: undefined };
    },
    gitInit: async (target) => {
      state.gitInits.push(target);
      if (state.gitThrows) throw new Error("git is not installed");
      if (!state.gitOk) return { ok: false, code: "git.failed", detail: "git init did not exit cleanly" };
      state.existing.add(joinPath(target, ".git"));
      state.nonEmpty.add(target);
      return { ok: true, value: undefined };
    },
  };
  return { fs, state };
}

function makeConvert(overrides = {}) {
  const { fs, state: fsState } = makeFs(overrides.fsState);
  const session = "session" in overrides ? overrides.session : SESSION;
  const sdkState = {
    moves: [],
    move: async (id, directory) => {
      sdkState.moves.push({ id, directory });
      return { ok: true, value: undefined };
    },
    // By default the server reports where the last move sent the session. A test can pin a
    // different answer (or null for one that cannot be read) through `sdk.reported`.
    reported: undefined,
    ...overrides.sdk,
  };
  const sdk = {
    moveSession: (id, directory) => sdkState.move(id, directory),
    getSession: async () => {
      const reported =
        sdkState.reported !== undefined
          ? sdkState.reported
          : sdkState.moves.length > 0
            ? sdkState.moves[sdkState.moves.length - 1].directory
            : TO;
      return reported === null
        ? { ok: false, code: "session.notFound" }
        : { ok: true, value: { directory: reported, busy: false } };
    },
  };
  const root = overrides.root === undefined ? ROOT : overrides.root;
  const convert = createConvert({
    sdk,
    fs,
    state: { settings: () => ({ root }) },
    Sessions: { Get: (id) => (session && session.id === id ? session : undefined) },
  });
  return { convert, fsState, sdkState };
}

function expectCode(result, expected) {
  assert.ok(result, "no Result returned");
  assert.strictEqual(result.ok, false, "expected a failure, got " + JSON.stringify(result));
  assert.strictEqual(result.code, expected);
}

test("plan: the session being converted must exist", async () => {
  const missing = makeConvert({ session: undefined });
  expectCode(await missing.convert.plan("ses_convert", { name: "x", location: OUT }), "session.notFound");

  const wrong = makeConvert({ session: { ...SESSION, id: "ses_other" } });
  expectCode(await wrong.convert.plan("ses_convert", { name: "x", location: OUT }), "session.notFound");
});

test("plan: a busy session is session.busy", async () => {
  const { convert } = makeConvert({ session: { ...SESSION, busy: true } });
  expectCode(await convert.plan(SESSION.id, { name: "x", location: OUT }), "session.busy");
});

test("plan: no root is root.unavailable", async () => {
  const { convert } = makeConvert({ root: null });
  expectCode(await convert.plan(SESSION.id, { name: "x", location: OUT }), "root.unavailable");
});

test("plan: the origin decides the variant: the root moves, a folder inside is copied", async () => {
  // A conversation at the root has nothing to copy: it is moved into the new project folder.
  const atRoot = makeConvert({ session: { ...SESSION, directory: ROOT } });
  const moved = await atRoot.convert.plan(SESSION.id, { name: "x", location: OUT });
  assert.ok(moved.ok, "plan failed: " + JSON.stringify(moved));
  assert.strictEqual(moved.value.variant, "move");

  // A conversation in a chat folder under the root is copied so it keeps its scratch history.
  const inside = makeConvert();
  const copied = await inside.convert.plan(SESSION.id, { name: "x", location: OUT });
  assert.ok(copied.ok, "plan failed: " + JSON.stringify(copied));
  assert.strictEqual(copied.value.variant, "copy");

  const outside = makeConvert({ session: { ...SESSION, directory: "C:\\Other\\chat" } });
  expectCode(await outside.convert.plan(SESSION.id, { name: "x", location: OUT }), "convert.sameFolder");
});

test("plan: invalid name and location keep their codes", async () => {
  const { convert } = makeConvert();
  expectCode(await convert.plan(SESSION.id, { name: "", location: OUT }), "name.empty");
  expectCode(await convert.plan(SESSION.id, { name: "demo", location: "" }), "path.notAbsolute");
});

test("plan: a missing location is path.missing", async () => {
  const { convert } = makeConvert();
  expectCode(await convert.plan(SESSION.id, { name: "demo", location: "C:\\Missing" }), "path.missing");
});

test("plan: a location that is not a folder is path.notDirectory", async () => {
  const { convert } = makeConvert({ fsState: { files: new Set([OUT]) } });
  expectCode(await convert.plan(SESSION.id, { name: "demo", location: OUT }), "path.notDirectory");
});

test("plan: a destination that is a file is path.notDirectory", async () => {
  const { convert } = makeConvert({
    fsState: { existing: new Set([ROOT, FROM, OUT, TO]), files: new Set([TO]) },
  });
  expectCode(await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT }), "path.notDirectory");
});

test("plan: the destination cannot be the root, inside the root or an ancestor of it", async () => {
  // The root is already one project (its own .git): a folder there never becomes a new project.
  const drive = "C:\\";
  const atRoot = makeConvert({ fsState: { existing: new Set([ROOT, FROM, OUT, drive]) } });
  expectCode(
    await atRoot.convert.plan(SESSION.id, { name: "Scratch Root", location: drive }),
    "convert.sameFolder"
  );

  const inside = makeConvert();
  expectCode(
    await inside.convert.plan(SESSION.id, { name: "otro-proyecto", location: ROOT }),
    "convert.sameFolder"
  );

  const ancestorRoot = "C:\\Users\\someone\\Scratch Chat";
  const ancestorFrom = joinPath(ancestorRoot, "chat");
  const ancestor = makeConvert({
    session: { ...SESSION, directory: ancestorFrom },
    root: ancestorRoot,
    fsState: { existing: new Set([ancestorRoot, ancestorFrom, "C:\\Users", "C:\\Users\\someone"]) },
  });
  expectCode(
    await ancestor.convert.plan(SESSION.id, { name: "someone", location: "C:\\Users" }),
    "convert.sameFolder"
  );

  assert.deepStrictEqual(atRoot.fsState.copyTree, [], "a rejected plan copied something");
  assert.deepStrictEqual(inside.fsState.copyTree, [], "a rejected plan copied something");
  assert.deepStrictEqual(atRoot.sdkState.moves, [], "a rejected plan moved the session");
  assert.deepStrictEqual(inside.sdkState.moves, [], "a rejected plan moved the session");
});

test("plan: the copy cannot land on, in or under the source", async () => {
  const same = makeConvert();
  expectCode(
    await same.convert.plan(SESSION.id, { name: "2026-12-08-chat", location: ROOT }),
    "convert.sameFolder"
  );

  const inside = makeConvert();
  expectCode(
    await inside.convert.plan(SESSION.id, { name: "deeper", location: FROM }),
    "convert.sameFolder"
  );

  // A destination above the source would copy the chat into its own ancestor.
  const ancestorRoot = "C:\\Users\\someone\\Scratch Chat";
  const ancestorFrom = joinPath(ancestorRoot, "chat");
  const ancestor = makeConvert({
    session: { ...SESSION, directory: ancestorFrom },
    root: ancestorRoot,
    fsState: { existing: new Set([ancestorRoot, ancestorFrom, "C:\\Users", "C:\\Users\\someone"]) },
  });
  expectCode(
    await ancestor.convert.plan(SESSION.id, { name: "someone", location: "C:\\Users" }),
    "convert.sameFolder"
  );
});

test("plan: a non-empty destination is target.exists", async () => {
  const { convert } = makeConvert({
    fsState: { existing: new Set([ROOT, FROM, OUT, TO]), nonEmpty: new Set([TO]) },
  });
  expectCode(await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT }), "target.exists");
});

test("plan: an existing empty destination is reusable", async () => {
  const { convert } = makeConvert({ fsState: { existing: new Set([ROOT, FROM, OUT, TO]) } });
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT });
  assert.ok(planned.ok, "plan failed: " + JSON.stringify(planned));
  assert.strictEqual(planned.value.reused, true);

  const ran = await convert.run(planned.value);
  assert.ok(ran.ok, "run failed: " + JSON.stringify(ran));
  assert.strictEqual(ran.value.directory, TO);
});

test("plan: success carries from, to and the session", async () => {
  const { convert } = makeConvert();
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT });
  assert.ok(planned.ok, "plan failed: " + JSON.stringify(planned));
  assert.strictEqual(planned.value.from, FROM);
  assert.strictEqual(planned.value.to, TO);
  assert.strictEqual(planned.value.session.id, SESSION.id);
  assert.strictEqual(planned.value.reused, false);
  assert.strictEqual(planned.value.variant, "copy");
});

test("run: copies, gits and moves the session, then verifies", async () => {
  const { convert, fsState, sdkState } = makeConvert();
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT });
  assert.ok(planned.ok, "plan failed: " + JSON.stringify(planned));

  const ran = await convert.run(planned.value);
  assert.ok(ran.ok, "run failed: " + JSON.stringify(ran));
  assert.strictEqual(ran.value.directory, TO);
  assert.strictEqual(ran.value.variant, "copy");
  assert.deepStrictEqual(fsState.copyTree, [[FROM, TO]]);
  assert.deepStrictEqual(fsState.gitInits, [TO]);
  assert.deepStrictEqual(sdkState.moves, [{ id: SESSION.id, directory: TO }]);
});

test("run: a failed move reports move.failed and removes nothing", async () => {
  const { convert, fsState } = makeConvert({ sdk: { move: async () => ({ ok: false, code: "move.failed" }) } });
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT });
  assert.ok(planned.ok);

  expectCode(await convert.run(planned.value), "move.failed");
  // Once the move was requested the server may already point at the copy, so it is never
  // deleted. What stays is the complete copy (copy + git), not a half-made folder.
  assert.deepStrictEqual(fsState.removed, [], "the source or the copy was removed");
  assert.ok(fsState.existing.has(TO), "the complete copy was not left in place");
  assert.deepStrictEqual(fsState.gitInits, [TO]);
});

test("run: a move the server did not honor is move.failed and deletes nothing", async () => {
  const { convert, fsState } = makeConvert({ sdk: { reported: FROM } });
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT });
  assert.ok(planned.ok);

  expectCode(await convert.run(planned.value), "move.failed");
  assert.deepStrictEqual(fsState.removed, []);
});

test("run: a partial copy is rolled back before the move", async () => {
  const { convert, fsState, sdkState } = makeConvert({ fsState: { copyAsFile: true } });
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT });
  assert.ok(planned.ok);

  expectCode(await convert.run(planned.value), "copy.partial");
  assert.deepStrictEqual(fsState.removed, [TO]);
  assert.deepStrictEqual(sdkState.moves, []);
});

test("run: a partial copy into a reused folder is not rolled back", async () => {
  const { convert, fsState } = makeConvert({
    fsState: { existing: new Set([ROOT, FROM, OUT, TO]), copyAsFile: true },
  });
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT });
  assert.ok(planned.ok);
  assert.strictEqual(planned.value.reused, true);

  expectCode(await convert.run(planned.value), "copy.partial");
  assert.deepStrictEqual(fsState.removed, [], "a reused folder was removed");
});

test("run: a failed git init rolls the copy back and never moves", async () => {
  const { convert, fsState, sdkState } = makeConvert({ fsState: { gitOk: false } });
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT });
  assert.ok(planned.ok);

  const ran = await convert.run(planned.value);
  expectCode(ran, "git.failed");
  assert.match(ran.detail, /git init did not exit cleanly/);
  assert.deepStrictEqual(fsState.removed, [TO]);
  assert.deepStrictEqual(sdkState.moves, []);
});

test("run: a failed git init in a reused folder is git.failed without rollback", async () => {
  const { convert, fsState, sdkState } = makeConvert({
    fsState: { existing: new Set([ROOT, FROM, OUT, TO]), gitOk: false },
  });
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT });
  assert.ok(planned.ok);

  expectCode(await convert.run(planned.value), "git.failed");
  assert.deepStrictEqual(fsState.removed, [], "a reused folder was removed");
  assert.deepStrictEqual(sdkState.moves, []);
});

test("run: a thrown git init is git.failed with the cause in the detail", async () => {
  const { convert } = makeConvert({ fsState: { gitThrows: true } });
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT });
  assert.ok(planned.ok);

  const ran = await convert.run(planned.value);
  expectCode(ran, "git.failed");
  assert.match(ran.detail, /git is not installed/);
});

test("run: a destination already inside a Git work tree is not given a nested repository", async () => {
  const { convert, fsState } = makeConvert({
    fsState: { existing: new Set([ROOT, FROM, OUT, joinPath(OUT, ".git")]) },
  });
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT });
  assert.ok(planned.ok, "plan failed: " + JSON.stringify(planned));

  const ran = await convert.run(planned.value);
  assert.ok(ran.ok, "run failed: " + JSON.stringify(ran));
  assert.deepStrictEqual(fsState.gitInits, [], "a nested repository was initialized");
});

test("run: a failed copy is copy.failed with nothing to roll back", async () => {
  const { convert, fsState, sdkState } = makeConvert({ fsState: { copyOk: false } });
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT });
  assert.ok(planned.ok);

  expectCode(await convert.run(planned.value), "copy.failed");
  assert.deepStrictEqual(fsState.removed, []);
  assert.deepStrictEqual(sdkState.moves, []);
});

test("run: re-inspects the destination: a non-empty folder that appeared after plan is target.exists", async () => {
  const { convert, fsState } = makeConvert();
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT });
  assert.ok(planned.ok);

  fsState.existing.add(TO);
  fsState.nonEmpty.add(TO);
  expectCode(await convert.run(planned.value), "target.exists");
  assert.deepStrictEqual(fsState.copyTree, []);
});

test("run: re-inspects the destination: an empty folder that appeared after plan is reused", async () => {
  const { convert, fsState } = makeConvert({ fsState: { gitOk: false } });
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT });
  assert.ok(planned.ok);
  assert.strictEqual(planned.value.reused, false);

  fsState.existing.add(TO);
  expectCode(await convert.run(planned.value), "git.failed");
  assert.deepStrictEqual(fsState.removed, [], "the folder found at run time was removed");
});

test("run: an invalid plan is copy.failed", async () => {
  const { convert } = makeConvert();
  expectCode(await convert.run(null), "copy.failed");
  expectCode(await convert.run(undefined), "copy.failed");
});

// ---- move variant: the conversation at the root is moved, never copied ------------------------

const AT_ROOT = { ...SESSION, directory: ROOT };

test("move: creates the final folder, gits it, moves the session and verifies it", async () => {
  const final = joinPath(OUT, "mi-chat");
  const { convert, fsState, sdkState } = makeConvert({ session: AT_ROOT });
  const planned = await convert.plan(SESSION.id, { name: "mi-chat", location: OUT });
  assert.ok(planned.ok, "plan failed: " + JSON.stringify(planned));
  assert.strictEqual(planned.value.variant, "move");
  assert.strictEqual(planned.value.from, ROOT);
  assert.strictEqual(planned.value.to, final);
  assert.strictEqual(planned.value.reused, false);

  const ran = await convert.run(planned.value);
  assert.ok(ran.ok, "run failed: " + JSON.stringify(ran));
  assert.deepStrictEqual(ran.value, { variant: "move", directory: final });
  assert.deepStrictEqual(fsState.mkdirs, [final], "the final folder was not created");
  assert.deepStrictEqual(fsState.gitInits, [final], "the final folder has no repository");
  assert.deepStrictEqual(sdkState.moves, [{ id: SESSION.id, directory: final }]);
  assert.deepStrictEqual(fsState.removed, [], "a successful move must never be rolled back");
});

test("move: the location is the container, so Desktop + app1 makes Desktop\\app1", async () => {
  const desktop = "C:\\Users\\someone\\Desktop";
  const final = joinPath(desktop, "app1");
  const { convert, fsState, sdkState } = makeConvert({
    session: AT_ROOT,
    fsState: { existing: new Set([ROOT, FROM, desktop]) },
  });

  const planned = await convert.plan(SESSION.id, { name: "app1", location: desktop });
  assert.ok(planned.ok, "plan failed: " + JSON.stringify(planned));
  assert.strictEqual(planned.value.to, final);
  const ran = await convert.run(planned.value);
  assert.ok(ran.ok, "run failed: " + JSON.stringify(ran));
  assert.strictEqual(ran.value.directory, final);
  assert.ok(fsState.mkdirs.includes(final), "the final folder was not created");
  assert.deepStrictEqual(sdkState.moves, [{ id: SESSION.id, directory: final }]);
});

test("move: a location at or inside the root is rejected before mkdir or move", async () => {
  const inside = joinPath(ROOT, "sub");
  const parent = parentPath(ROOT);
  const rootLeaf = ROOT.split(/[\\/]+/).filter((part) => part !== "").pop();
  const { convert, fsState, sdkState } = makeConvert({
    session: AT_ROOT,
    fsState: { existing: new Set([ROOT, FROM, OUT, inside, parent]) },
  });

  expectCode(await convert.plan(SESSION.id, { name: "x", location: ROOT }), "convert.sameFolder");
  expectCode(await convert.plan(SESSION.id, { name: "x", location: inside }), "convert.sameFolder");
  // The location is outside the root, but the name rebuilds the root itself.
  expectCode(await convert.plan(SESSION.id, { name: rootLeaf, location: parent }), "convert.sameFolder");

  assert.deepStrictEqual(fsState.mkdirs, [], "a folder was made");
  assert.deepStrictEqual(sdkState.moves, [], "the session was moved");
});

test("move: a destination that is an ancestor of the root is rejected before mkdir or move", async () => {
  const deepRoot = "C:\\Users\\someone\\Scratch Chat";
  const parent = parentPath(deepRoot);
  const grandparent = parentPath(parent);
  const parentLeaf = parent.split(/[\\/]+/).filter((part) => part !== "").pop();
  const { convert, fsState, sdkState } = makeConvert({
    session: { ...SESSION, directory: deepRoot },
    root: deepRoot,
    fsState: { existing: new Set([deepRoot, parent, grandparent]) },
  });

  expectCode(
    await convert.plan(SESSION.id, { name: parentLeaf, location: grandparent }),
    "convert.sameFolder"
  );
  assert.deepStrictEqual(fsState.mkdirs, [], "a folder was made");
  assert.deepStrictEqual(sdkState.moves, [], "the session was moved");
});

test("move: a location that does not exist is path.missing and moves nothing", async () => {
  const { convert, fsState, sdkState } = makeConvert({ session: AT_ROOT });
  expectCode(await convert.plan(SESSION.id, { name: "x", location: "C:\\Nope" }), "path.missing");
  assert.deepStrictEqual(fsState.mkdirs, []);
  assert.deepStrictEqual(sdkState.moves, []);
});

test("move: a location that is a file is path.notDirectory", async () => {
  const { convert, sdkState } = makeConvert({ session: AT_ROOT, fsState: { files: new Set([OUT]) } });
  expectCode(await convert.plan(SESSION.id, { name: "x", location: OUT }), "path.notDirectory");
  assert.deepStrictEqual(sdkState.moves, []);
});

test("move: an existing empty final folder is reused without mkdirs, and gitted", async () => {
  const final = joinPath(OUT, "mi-chat");
  const { convert, fsState, sdkState } = makeConvert({
    session: AT_ROOT,
    fsState: { existing: new Set([ROOT, FROM, OUT, final]) },
  });

  const planned = await convert.plan(SESSION.id, { name: "mi-chat", location: OUT });
  assert.ok(planned.ok, "plan failed: " + JSON.stringify(planned));
  assert.strictEqual(planned.value.reused, true);
  const ran = await convert.run(planned.value);
  assert.ok(ran.ok, "run failed: " + JSON.stringify(ran));
  assert.strictEqual(fsState.mkdirs.includes(final), false, "an existing folder was created again");
  assert.deepStrictEqual(fsState.gitInits, [final]);
  assert.deepStrictEqual(sdkState.moves, [{ id: SESSION.id, directory: final }]);
});

test("move: an existing non-empty final folder is target.exists and moves nothing", async () => {
  const final = joinPath(OUT, "mi-chat");
  const { convert, fsState, sdkState } = makeConvert({
    session: AT_ROOT,
    fsState: { existing: new Set([ROOT, FROM, OUT, final]), nonEmpty: new Set([final]) },
  });

  expectCode(await convert.plan(SESSION.id, { name: "mi-chat", location: OUT }), "target.exists");
  assert.deepStrictEqual(fsState.mkdirs, []);
  assert.deepStrictEqual(fsState.gitInits, []);
  assert.deepStrictEqual(fsState.removed, []);
  assert.deepStrictEqual(sdkState.moves, []);
});

test("move: a destination already inside a Git work tree is not given a nested repository", async () => {
  const final = joinPath(OUT, "mi-chat");
  const { convert, fsState, sdkState } = makeConvert({
    session: AT_ROOT,
    fsState: { existing: new Set([ROOT, FROM, OUT, joinPath(OUT, ".git")]) },
  });

  const planned = await convert.plan(SESSION.id, { name: "mi-chat", location: OUT });
  assert.ok(planned.ok, "plan failed: " + JSON.stringify(planned));
  const ran = await convert.run(planned.value);
  assert.ok(ran.ok, "run failed: " + JSON.stringify(ran));
  assert.deepStrictEqual(fsState.gitInits, [], "a nested repository was initialized");
  assert.ok(fsState.existing.has(final), "the final folder was not created");
  assert.deepStrictEqual(sdkState.moves, [{ id: SESSION.id, directory: final }]);
});

test("move: a failed git init rolls back only a folder it created", async () => {
  const final = joinPath(OUT, "nueva");
  const { convert, fsState } = makeConvert({ session: AT_ROOT, fsState: { gitOk: false } });
  const planned = await convert.plan(SESSION.id, { name: "nueva", location: OUT });
  assert.ok(planned.ok, "plan failed: " + JSON.stringify(planned));

  expectCode(await convert.run(planned.value), "git.failed");
  assert.deepStrictEqual(fsState.removed, [final]);
});

test("move: a failed git init keeps a reused folder", async () => {
  const final = joinPath(OUT, "mi-chat");
  const { convert, fsState } = makeConvert({
    session: AT_ROOT,
    fsState: { existing: new Set([ROOT, FROM, OUT, final]), gitOk: false },
  });
  const planned = await convert.plan(SESSION.id, { name: "mi-chat", location: OUT });
  assert.ok(planned.ok, "plan failed: " + JSON.stringify(planned));

  expectCode(await convert.run(planned.value), "git.failed");
  assert.deepStrictEqual(fsState.removed, [], "a reused folder was deleted");
});

test("move: a failed move never deletes the folder it created", async () => {
  const final = joinPath(OUT, "nueva");
  const { convert, fsState } = makeConvert({
    session: AT_ROOT,
    sdk: { move: async () => ({ ok: false, code: "move.failed" }) },
  });
  const planned = await convert.plan(SESSION.id, { name: "nueva", location: OUT });
  assert.ok(planned.ok, "plan failed: " + JSON.stringify(planned));

  expectCode(await convert.run(planned.value), "move.failed");
  // The server may already point at the folder even when the answer is lost: nothing is removed.
  assert.deepStrictEqual(fsState.removed, [], "the folder of a failed move was deleted");
  assert.ok(fsState.existing.has(final));
});

test("move: a move the server did not honor never deletes the folder", async () => {
  const final = joinPath(OUT, "mi-chat");
  const { convert, fsState } = makeConvert({ session: AT_ROOT, sdk: { reported: ROOT } });
  const planned = await convert.plan(SESSION.id, { name: "mi-chat", location: OUT });
  assert.ok(planned.ok, "plan failed: " + JSON.stringify(planned));

  expectCode(await convert.run(planned.value), "move.failed");
  assert.deepStrictEqual(fsState.removed, [], "the folder was removed after the move");
  assert.ok(fsState.existing.has(final));
});

test("move: an invalid name is rejected before the disk and the session", async () => {
  const { convert, fsState, sdkState } = makeConvert({ session: AT_ROOT });
  expectCode(await convert.plan(SESSION.id, { name: "a:b", location: OUT }), "name.illegalChars");
  // Same order as the copy variant: an invalid name wins over an invalid location.
  expectCode(await convert.plan(SESSION.id, { name: "a:b", location: "relative" }), "name.illegalChars");
  expectCode(await convert.plan(SESSION.id, { name: "CON", location: OUT }), "name.reservedWord");
  expectCode(await convert.plan(SESSION.id, { name: "", location: OUT }), "name.empty");
  assert.deepStrictEqual(fsState.mkdirs, []);
  assert.deepStrictEqual(sdkState.moves, []);
});

test("move: a busy session is session.busy and no folder is made", async () => {
  const { convert, fsState, sdkState } = makeConvert({ session: { ...AT_ROOT, busy: true } });
  expectCode(await convert.plan(SESSION.id, { name: "x", location: OUT }), "session.busy");
  assert.deepStrictEqual(fsState.mkdirs, []);
  assert.deepStrictEqual(sdkState.moves, []);
});
test("moveSession sends a flat {directory}, not {location:{directory}}", async () => {
  const calls = [];
  const sdk = createSdk({
    EncodeUri: (value) => encodeURIComponent(value),
    RequestAsync: async (method, url, body) => {
      calls.push({ method, url, body });
      return { ok: true, status: 204, json: undefined, text: "" };
    },
  });
  const moved = await sdk.moveSession("ses_1", TO);
  assert.ok(moved.ok, "move reported " + JSON.stringify(moved));
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].method, "POST");
  assert.strictEqual(calls[0].url, "/api/session/ses_1/move");
  assert.deepStrictEqual(calls[0].body, { directory: TO });
});

test("errorField flags only the field the error is about", () => {
  assert.strictEqual(errorField("name.empty"), "name");
  assert.strictEqual(errorField("name.illegalChars"), "name");
  assert.strictEqual(errorField("target.exists"), "name");
  assert.strictEqual(errorField("path.notAbsolute"), "location");
  assert.strictEqual(errorField("path.notWritable"), "location");
  assert.strictEqual(errorField("path.missing"), "location");
  assert.strictEqual(errorField("path.notDirectory"), "location");
  assert.strictEqual(errorField("convert.sameFolder"), "location");
  assert.strictEqual(errorField("move.failed"), null);
  assert.strictEqual(errorField("copy.partial"), null);
  assert.strictEqual(errorField(undefined), null);
});
