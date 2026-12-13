"use strict";

// Pure unit tests for src/projects.js: the plugin's fs, sdk and Layout are injected, so no host.
// Each check builds its own folder under %TEMP%\\opencode and removes it at the end.
// The last checks cover src/sdk.js `initVcs`, which has no test file of its own.

const assert = require("assert");
const nodeFs = require("fs");
const os = require("os");
const path = require("path");

const { createProjects } = require("../src/projects.js");
const { createSdk } = require("../src/sdk.js");

let passes = 0;
let failures = 0;
let seq = 0;

function check(label, fn) {
  return Promise.resolve()
    .then(fn)
    .then(
      function () {
        passes += 1;
        console.log("ok - " + label);
      },
      function (err) {
        failures += 1;
        console.log("not ok - " + label);
        const lines = String((err && err.stack) || err).split("\n");
        console.log("  " + lines.slice(0, 3).join("\n  "));
      }
    );
}

function expectCode(result, expected) {
  assert.ok(result, "no Result returned");
  assert.strictEqual(result.ok, false, "expected a failure, got " + JSON.stringify(result));
  assert.strictEqual(result.code, expected, "expected code " + expected);
}

function tempRoot() {
  seq += 1;
  const dir = path.join(os.tmpdir(), "opencode", "scratch-projects-" + process.pid + "-" + seq);
  nodeFs.rmSync(dir, { recursive: true, force: true });
  nodeFs.mkdirSync(dir, { recursive: true });
  return dir;
}

// Injectable fs like src/fs.js, backed by the real disk only inside the temp root.
// options: base (localAppData override), deny (boolean or Set of paths mkdirs refuses),
// throwing (Set of paths exists/isDirectory reject on), dirs (Set of paths isDirectory treats
// as real folders even when the disk says otherwise), gitInit (a function replacing the call).
function makeFs(base, options) {
  const opts = options || {};
  const calls = { exists: [], mkdirs: [], gitInit: [] };
  const throwing = opts.throwing || new Set();
  return {
    calls: calls,
    localAppData: async function () {
      return opts.base === undefined ? base : opts.base;
    },
    exists: async function (target) {
      calls.exists.push(target);
      if (throwing.has(target)) throw new Error('Ipc "local.fs" is unavailable: failed');
      return nodeFs.existsSync(target);
    },
    isDirectory: async function (target) {
      if (throwing.has(target)) throw new Error('Ipc "local.fs" is unavailable: failed');
      if (opts.dirs && opts.dirs.has(target)) return true;
      return nodeFs.existsSync(target) && nodeFs.statSync(target).isDirectory();
    },
    isEmpty: async function (target) {
      if (!nodeFs.existsSync(target) || !nodeFs.statSync(target).isDirectory()) return false;
      return nodeFs.readdirSync(target).length === 0;
    },
    mkdirs: async function (target) {
      calls.mkdirs.push(target);
      const deny = opts.deny;
      if (deny === true || (deny && typeof deny.has === "function" && deny.has(target))) {
        return { ok: false, code: "path.notWritable", detail: "access denied" };
      }
      try {
        nodeFs.mkdirSync(target, { recursive: true });
        return { ok: true, value: undefined };
      } catch (err) {
        return { ok: false, code: "path.notWritable", detail: String((err && err.message) || err) };
      }
    },
    removeTree: async function (target) {
      nodeFs.rmSync(target, { recursive: true, force: true });
      return { ok: true, value: undefined };
    },
    copyTree: async function () {
      return { ok: true, value: undefined };
    },
    gitInit: async function (target) {
      calls.gitInit.push(target);
      if (typeof opts.gitInit === "function") return opts.gitInit(target);
      return { ok: true, value: undefined };
    },
    isGitRepo: async function () {
      return false;
    },
  };
}

// settings may be a plain object or a function (so a store that throws can be tested).
function makeProjects(settings, fs, opened, init) {
  const calls = { initVcs: [] };
  const sdk = {
    calls: calls,
    initVcs: async function (directory, provider) {
      calls.initVcs.push([directory, provider]);
      return init ? init(directory, provider) : { ok: true, value: "initialized" };
    },
  };
  const state = {
    settings: typeof settings === "function" ? settings : function () {
      return settings;
    },
  };
  const Layout = {
    OpenDraft: function (spec) {
      opened.push(spec);
    },
  };
  return createProjects({ sdk: sdk, fs: fs, state: state, Layout: Layout });
}

async function main() {
  // ---- defaultLocation ---------------------------------------------------------------------

  await check("defaultLocation: the saved choice wins, else a default under localAppData", async function () {
    const base = tempRoot();
    try {
      const saved = path.join(base, "Elsewhere Projects");
      assert.strictEqual(await makeProjects({ location: saved }, makeFs(base), []).defaultLocation(), saved);
      assert.strictEqual(
        await makeProjects({}, makeFs(base), []).defaultLocation(),
        path.join(base, "Scratch-Chat-Projects")
      );
      assert.strictEqual(await makeProjects({}, makeFs(base, { base: "" }), []).defaultLocation(), null);
    } finally {
      nodeFs.rmSync(base, { recursive: true, force: true });
    }
  });

  await check("defaultLocation: a saved choice outside the root wins over the root", async function () {
    const base = tempRoot();
    try {
      const root = path.join(base, "Downloads");
      nodeFs.mkdirSync(root, { recursive: true });
      const saved = path.join(base, "Elsewhere Projects");
      const projects = makeProjects({ root: root, location: saved }, makeFs(base), []);
      assert.strictEqual(await projects.defaultLocation(), saved);
    } finally {
      nodeFs.rmSync(base, { recursive: true, force: true });
    }
  });

  await check("defaultLocation: never the root or a folder inside it", async function () {
    const base = tempRoot();
    try {
      const root = path.join(base, "Downloads");
      nodeFs.mkdirSync(root, { recursive: true });
      const parent = path.dirname(root);

      // No saved choice: the root's parent is proposed, never the root itself.
      assert.strictEqual(await makeProjects({ root: root }, makeFs(base), []).defaultLocation(), parent);

      // A saved choice at or inside the root is replaced by the same parent.
      assert.strictEqual(
        await makeProjects({ root: root, location: root }, makeFs(base), []).defaultLocation(),
        parent
      );
      assert.strictEqual(
        await makeProjects({ root: root, location: path.join(root, "chat") }, makeFs(base), []).defaultLocation(),
        parent
      );
    } finally {
      nodeFs.rmSync(base, { recursive: true, force: true });
    }
  });

  await check("defaultLocation: a missing, unreadable, file or invalid root falls back", async function () {
    const base = tempRoot();
    try {
      const root = path.join(base, "Downloads");
      const saved = path.join(base, "Elsewhere Projects");
      const fallback = path.join(base, "Scratch-Chat-Projects");

      // Missing from the disk: the saved choice still answers.
      assert.strictEqual(
        await makeProjects({ root: root, location: saved }, makeFs(base), []).defaultLocation(),
        saved
      );

      // Present but a file, not a folder.
      nodeFs.writeFileSync(root, "x");
      assert.strictEqual(await makeProjects({ root: root }, makeFs(base), []).defaultLocation(), fallback);
      nodeFs.rmSync(root, { force: true });

      // The fs call rejects (an unloaded bridge): the fallback is kept, nothing throws.
      assert.strictEqual(
        await makeProjects({ root: root }, makeFs(base, { throwing: new Set([root]) }), []).defaultLocation(),
        fallback
      );

      // Not an absolute path: the shared validator rejects it before the disk.
      assert.strictEqual(await makeProjects({ root: "Downloads" }, makeFs(base), []).defaultLocation(), fallback);
    } finally {
      nodeFs.rmSync(base, { recursive: true, force: true });
    }
  });

  await check("defaultLocation: trims the root and the saved choice", async function () {
    const base = tempRoot();
    try {
      const root = path.join(base, "Downloads");
      nodeFs.mkdirSync(root, { recursive: true });
      const saved = path.join(base, "Elsewhere Projects");

      // Padded root: the parent is found only if the root was trimmed before validation.
      assert.strictEqual(
        await makeProjects({ root: "  " + root + "  " }, makeFs(base), []).defaultLocation(),
        path.dirname(root)
      );
      // Padded saved choice comes back trimmed.
      assert.strictEqual(
        await makeProjects({ root: root, location: "  " + saved + "  " }, makeFs(base), []).defaultLocation(),
        saved
      );
      // Blank saved choice counts as unset.
      assert.strictEqual(
        await makeProjects({ root: root, location: "   " }, makeFs(base), []).defaultLocation(),
        path.dirname(root)
      );
    } finally {
      nodeFs.rmSync(base, { recursive: true, force: true });
    }
  });

  await check("defaultLocation: null when the fallback itself sits inside the root", async function () {
    const base = tempRoot();
    try {
      // A drive root has no parent, so the fallback is the only candidate left; it is inside.
      const driveRoot = path.parse(base).root;
      const fs = makeFs(base, { dirs: new Set([driveRoot]) });
      assert.strictEqual(await makeProjects({ root: driveRoot }, fs, []).defaultLocation(), null);
    } finally {
      nodeFs.rmSync(base, { recursive: true, force: true });
    }
  });

  await check("defaultLocation: a settings read that throws keeps the defaults", async function () {
    const base = tempRoot();
    try {
      const broken = function () {
        throw new Error("store is gone");
      };
      assert.strictEqual(
        await makeProjects(broken, makeFs(base), []).defaultLocation(),
        path.join(base, "Scratch-Chat-Projects")
      );
    } finally {
      nodeFs.rmSync(base, { recursive: true, force: true });
    }
  });

  // ---- checkTarget -------------------------------------------------------------------------

  await check("checkTarget creates the built-in default parent when it is missing", async function () {
    const base = tempRoot();
    try {
      const fs = makeFs(base);
      const opened = [];
      const projects = makeProjects({}, fs, opened);
      const location = await projects.defaultLocation();
      assert.strictEqual(location, path.join(base, "Scratch-Chat-Projects"));
      assert.strictEqual(nodeFs.existsSync(location), false, "parent existed before the check");

      const result = await projects.checkTarget({ name: "demo", location: location });
      assert.ok(result.ok, "expected ok, got " + JSON.stringify(result));
      assert.strictEqual(result.value.directory, path.join(location, "demo"));
      assert.ok(nodeFs.existsSync(location), "parent was not created");
      assert.ok(nodeFs.statSync(location).isDirectory(), "parent is not a directory");
      assert.strictEqual(result.value.exists, false, "the project folder must not exist yet");

      const made = await projects.create({ name: "demo", location: location });
      assert.ok(made.ok, "create failed: " + JSON.stringify(made));
      assert.ok(nodeFs.existsSync(path.join(location, "demo")), "project folder was not created");
      assert.strictEqual(opened.length, 1, "no draft opened");
      assert.strictEqual(opened[0].directory, path.join(location, "demo"));
      assert.strictEqual(made.value.git, true);
      assert.strictEqual(made.value.warning, undefined);
      // Local git ran; the server was not asked once it worked.
      assert.deepStrictEqual(fs.calls.gitInit, [path.join(location, "demo")]);
    } finally {
      nodeFs.rmSync(base, { recursive: true, force: true });
    }
  });

  await check("checkTarget reports an existing project folder instead of rejecting it", async function () {
    const base = tempRoot();
    try {
      const location = path.join(base, "Scratch-Chat-Projects");
      const directory = path.join(location, "demo");
      nodeFs.mkdirSync(directory, { recursive: true });
      const projects = makeProjects({}, makeFs(base), []);

      const target = await projects.checkTarget({ name: "demo", location: location });
      assert.ok(target.ok, "expected ok, got " + JSON.stringify(target));
      assert.strictEqual(target.value.directory, directory);
      assert.strictEqual(target.value.exists, true);
    } finally {
      nodeFs.rmSync(base, { recursive: true, force: true });
    }
  });

  await check("checkTarget reports path.notWritable when the default parent cannot be made", async function () {
    const base = tempRoot();
    try {
      const projects = makeProjects({}, makeFs(base, { deny: true }), []);
      const location = await projects.defaultLocation();
      const result = await projects.checkTarget({ name: "demo", location: location });
      expectCode(result, "path.notWritable");
      assert.strictEqual(nodeFs.existsSync(location), false, "something was created anyway");
    } finally {
      nodeFs.rmSync(base, { recursive: true, force: true });
    }
  });

  await check("checkTarget never creates a location the user picked", async function () {
    const base = tempRoot();
    try {
      const chosen = path.join(base, "Elsewhere Projects");
      const saved = makeProjects({ location: chosen }, makeFs(base), []);
      assert.strictEqual(await saved.defaultLocation(), chosen);
      expectCode(await saved.checkTarget({ name: "demo", location: chosen }), "path.notWritable");
      assert.strictEqual(nodeFs.existsSync(chosen), false, "a saved location was created");

      const typed = path.join(base, "Typed Projects");
      const fs = makeFs(base);
      const started = makeProjects({}, fs, []);
      expectCode(await started.checkTarget({ name: "demo", location: typed }), "path.notWritable");
      assert.strictEqual(nodeFs.existsSync(typed), false, "a typed location was created");
      assert.strictEqual(fs.calls.mkdirs.length, 0, "mkdirs was called for a user location");
    } finally {
      nodeFs.rmSync(base, { recursive: true, force: true });
    }
  });

  await check("checkTarget: invalid names and relative locations keep their code and detail", async function () {
    const base = tempRoot();
    try {
      const fs = makeFs(base);
      const projects = makeProjects({}, fs, []);

      const empty = await projects.checkTarget({ name: "", location: path.join(base, "p") });
      expectCode(empty, "name.empty");
      assert.strictEqual(empty.detail, "name is empty", "the validator detail was dropped");

      expectCode(await projects.checkTarget({ name: "CON", location: path.join(base, "p") }), "name.reservedWord");

      const relative = await projects.checkTarget({ name: "demo", location: "" });
      expectCode(relative, "path.notAbsolute");
      assert.strictEqual(relative.detail, "path is empty", "the validator detail was dropped");

      assert.strictEqual(fs.calls.mkdirs.length, 0, "validation failures touched the disk");
    } finally {
      nodeFs.rmSync(base, { recursive: true, force: true });
    }
  });

  await check("checkTarget: an unavailable fs bridge rejects; the dialog owns the message", async function () {
    const base = tempRoot();
    try {
      const location = path.join(base, "Desk");
      const projects = makeProjects({}, makeFs(base, { throwing: new Set([location]) }), []);
      let caught = null;
      try {
        await projects.checkTarget({ name: "asfa", location: location });
      } catch (err) {
        caught = err;
      }
      assert.ok(caught, "expected the fs error to reject");
      assert.ok(/unavailable/.test(String(caught && caught.message)), "unexpected error: " + caught);
    } finally {
      nodeFs.rmSync(base, { recursive: true, force: true });
    }
  });

  // ---- create ------------------------------------------------------------------------------

  await check("create: a double failure still opens, and carries the real local reason", async function () {
    const base = tempRoot();
    try {
      const message = "fatal: could not create work tree";
      const fs = makeFs(base, {
        gitInit: function () {
          return { ok: false, code: "git.failed", detail: message };
        },
      });
      const opened = [];
      const projects = makeProjects({}, fs, opened, function () {
        return { ok: false, code: "git.missing", detail: "git not found" };
      });
      const location = path.join(base, "Scratch-Chat-Projects");
      const made = await projects.create({ name: "demo", location: location });
      assert.ok(made.ok, "create failed: " + JSON.stringify(made));
      assert.strictEqual(made.value.directory, path.join(location, "demo"));
      assert.strictEqual(made.value.git, false, "a missing repository must be reported");
      assert.strictEqual(made.value.warning, "git.failed");
      assert.strictEqual(made.value.warningDetail, message, "the local reason wins");
      assert.ok(nodeFs.existsSync(path.join(location, "demo")), "the folder was rolled back");
      assert.strictEqual(opened.length, 1, "the draft did not open");
    } finally {
      nodeFs.rmSync(base, { recursive: true, force: true });
    }
  });

  await check("create: the server succeeds after a local failure (already a repo is success)", async function () {
    const base = tempRoot();
    try {
      const fs = makeFs(base, {
        gitInit: function () {
          return { ok: false, code: "git.failed", detail: "local git refused" };
        },
      });
      const opened = [];
      const projects = makeProjects({}, fs, opened, function () {
        return { ok: true, value: "already" };
      });
      const location = path.join(base, "Scratch-Chat-Projects");
      const made = await projects.create({ name: "demo", location: location });
      assert.ok(made.ok, "create failed: " + JSON.stringify(made));
      assert.strictEqual(made.value.git, true);
      assert.strictEqual(made.value.warning, undefined);
      assert.deepStrictEqual(fs.calls.gitInit, [path.join(location, "demo")]);
      assert.strictEqual(opened.length, 1);
    } finally {
      nodeFs.rmSync(base, { recursive: true, force: true });
    }
  });

  await check("create: a server failure after a local one uses the server code as detail", async function () {
    const base = tempRoot();
    try {
      const fs = makeFs(base, {
        gitInit: function () {
          // A Result with no detail: the server's code is the only reason left.
          return { ok: false, code: "git.failed" };
        },
      });
      const opened = [];
      const projects = makeProjects({}, fs, opened, function () {
        return { ok: false, code: "vcs.conflict" };
      });
      const made = await projects.create({ name: "demo", location: path.join(base, "Scratch-Chat-Projects") });
      assert.ok(made.ok, "create failed: " + JSON.stringify(made));
      assert.strictEqual(made.value.git, false);
      assert.strictEqual(made.value.warning, "git.failed");
      assert.strictEqual(made.value.warningDetail, "vcs.conflict");
      assert.strictEqual(opened.length, 1);
    } finally {
      nodeFs.rmSync(base, { recursive: true, force: true });
    }
  });

  await check("create: a thrown local git keeps its message when the server also fails", async function () {
    const base = tempRoot();
    try {
      const fs = makeFs(base, {
        gitInit: function () {
          throw new Error("spawn git ENOENT");
        },
      });
      const projects = makeProjects({}, fs, [], function () {
        return { ok: false, code: "http.error", detail: "conflict" };
      });
      const made = await projects.create({ name: "demo", location: path.join(base, "Scratch-Chat-Projects") });
      assert.ok(made.ok, "create failed: " + JSON.stringify(made));
      assert.strictEqual(made.value.warning, "git.failed");
      assert.strictEqual(made.value.warningDetail, "spawn git ENOENT");
    } finally {
      nodeFs.rmSync(base, { recursive: true, force: true });
    }
  });

  await check("create: initGit=false skips local git and the server vcs, with no warning", async function () {
    const base = tempRoot();
    try {
      const fs = makeFs(base);
      const opened = [];
      const calls = { initVcs: [] };
      const projects = makeProjects({ initGit: false }, fs, opened, function (directory, provider) {
        calls.initVcs.push([directory, provider]);
        return { ok: true, value: "initialized" };
      });
      const location = path.join(base, "Scratch-Chat-Projects");
      const directory = path.join(location, "demo");
      const made = await projects.create({ name: "demo", location: location });
      assert.ok(made.ok, "create failed: " + JSON.stringify(made));
      assert.strictEqual(made.value.git, false);
      assert.strictEqual(made.value.warning, undefined);
      assert.deepStrictEqual(fs.calls.gitInit, []);
      assert.deepStrictEqual(calls.initVcs, []);
      assert.ok(nodeFs.existsSync(directory), "the folder was not created");
      assert.deepStrictEqual(opened, [{ directory: directory }]);
    } finally {
      nodeFs.rmSync(base, { recursive: true, force: true });
    }
  });

  await check("create: a settings read that throws keeps initGit on", async function () {
    const base = tempRoot();
    try {
      const fs = makeFs(base);
      const broken = function () {
        throw new Error("store is gone");
      };
      const made = await makeProjects(broken, fs, []).create({
        name: "demo",
        location: path.join(base, "Scratch-Chat-Projects"),
      });
      assert.ok(made.ok, "create failed: " + JSON.stringify(made));
      assert.strictEqual(made.value.git, true);
      assert.deepStrictEqual(fs.calls.gitInit, [path.join(base, "Scratch-Chat-Projects", "demo")]);
    } finally {
      nodeFs.rmSync(base, { recursive: true, force: true });
    }
  });

  await check("create: an existing folder is name.exists and is not touched", async function () {
    const base = tempRoot();
    try {
      const location = path.join(base, "Scratch-Chat-Projects");
      const directory = path.join(location, "demo");
      nodeFs.mkdirSync(directory, { recursive: true });
      const fs = makeFs(base);
      const opened = [];
      const projects = makeProjects({}, fs, opened);
      expectCode(await projects.create({ name: "demo", location: location }), "name.exists");
      assert.strictEqual(fs.calls.mkdirs.includes(directory), false);
      assert.deepStrictEqual(fs.calls.gitInit, []);
      assert.deepStrictEqual(opened, []);
    } finally {
      nodeFs.rmSync(base, { recursive: true, force: true });
    }
  });

  await check("create: a name with spaces becomes one folder", async function () {
    const base = tempRoot();
    try {
      const location = path.join(base, "Scratch-Chat-Projects");
      nodeFs.mkdirSync(location, { recursive: true });
      const projects = makeProjects({}, makeFs(base), []);
      const made = await projects.create({ name: "my project", location: location });
      assert.ok(made.ok, "create failed: " + JSON.stringify(made));
      assert.strictEqual(made.value.directory, path.join(location, "my project"));
      assert.ok(nodeFs.existsSync(path.join(location, "my project")));
    } finally {
      nodeFs.rmSync(base, { recursive: true, force: true });
    }
  });

  await check("create: a folder that cannot be written is path.notWritable", async function () {
    const base = tempRoot();
    try {
      const location = path.join(base, "Desk");
      nodeFs.mkdirSync(location, { recursive: true });
      const directory = path.join(location, "asfa");
      const projects = makeProjects({}, makeFs(base, { deny: new Set([directory]) }), []);
      expectCode(await projects.create({ name: "asfa", location: location }), "path.notWritable");
      assert.strictEqual(nodeFs.existsSync(directory), false);
    } finally {
      nodeFs.rmSync(base, { recursive: true, force: true });
    }
  });

  // ---- src/sdk.js initVcs ------------------------------------------------------------------

  function makeServer(response) {
    const calls = [];
    return {
      calls: calls,
      EncodeUri: function (value) {
        return encodeURIComponent(value);
      },
      RequestAsync: async function (method, url, body) {
        calls.push({ method: method, url: url, body: body });
        return response;
      },
    };
  }

  await check("initVcs: a 204 is initialized and hits the documented endpoint", async function () {
    const server = makeServer({ ok: true, status: 204, json: null, text: "" });
    const sdk = createSdk(server);
    const result = await sdk.initVcs("C:\\tmp", "git");
    assert.ok(result.ok, "expected ok, got " + JSON.stringify(result));
    assert.strictEqual(result.value, "initialized");
    assert.strictEqual(server.calls.length, 1);
    assert.strictEqual(server.calls[0].method, "POST");
    assert.strictEqual(
      server.calls[0].url,
      "/api/vcs/init?location[directory]=" + encodeURIComponent("C:\\tmp") + "&provider=git"
    );
  });

  await check("initVcs: a 409 is already (the folder has a repository)", async function () {
    const server = makeServer({ ok: false, status: 409, json: { message: "Conflict" }, text: "Conflict" });
    const result = await createSdk(server).initVcs("C:\\tmp");
    assert.ok(result.ok, "expected ok, got " + JSON.stringify(result));
    assert.strictEqual(result.value, "already");
  });

  await check("initVcs: other answers keep http.error and network.error", async function () {
    const server = makeServer({ ok: false, status: 500, json: null, text: "boom" });
    const failed = await createSdk(server).initVcs("C:\\tmp");
    expectCode(failed, "http.error");
    assert.strictEqual(failed.detail, "boom");

    const rejected = {
      EncodeUri: function (value) {
        return encodeURIComponent(value);
      },
      RequestAsync: async function () {
        throw new Error("socket closed");
      },
    };
    expectCode(await createSdk(rejected).initVcs("C:\\tmp"), "network.error");
  });
}

main().then(
  function () {
    console.log("PASSES=" + passes + " FAILURES=" + failures);
    process.exitCode = failures === 0 ? 0 : 1;
  },
  function (err) {
    console.log("not ok - harness: " + String((err && err.stack) || err));
    process.exitCode = 1;
  }
);
