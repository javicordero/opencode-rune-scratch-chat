"use strict";

// Pure unit tests for src/projects.js: the plugin's fs, sdk and Layout are injected, so no host.
// Each check builds its own folder under %TEMP%\\opencode and removes it at the end.

const assert = require("assert");
const nodeFs = require("fs");
const os = require("os");
const path = require("path");

const { createProjects } = require("../src/projects.js");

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
function makeFs(base, options) {
  const opts = options || {};
  const calls = { exists: [], mkdirs: [] };
  return {
    calls: calls,
    localAppData: async function () {
      return base;
    },
    exists: async function (target) {
      calls.exists.push(target);
      if (opts.hide && target === opts.hide) return false;
      return nodeFs.existsSync(target);
    },
    isDirectory: async function (target) {
      return nodeFs.existsSync(target) && nodeFs.statSync(target).isDirectory();
    },
    mkdirs: async function (target) {
      calls.mkdirs.push(target);
      if (opts.deny) return { ok: false, code: "path.notWritable", detail: "access denied" };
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
    gitInit: async function () {
      return { ok: true, value: undefined };
    },
    isGitRepo: async function () {
      return false;
    },
  };
}

function makeProjects(settings, fs, opened, init) {
  const calls = { initVcs: [] };
  const sdk = {
    calls: calls,
    initVcs: async function (directory, provider) {
      calls.initVcs.push([directory, provider]);
      return init ? init(directory, provider) : { ok: true, value: { vcs: "git", root: "" } };
    },
  };
  const state = {
    settings: function () {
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
  await check("checkTarget creates the built-in default parent when it is missing", async function () {
  const base = tempRoot();
  try {
    const fs = makeFs(base);
    const opened = [];
    const inits = [];
    const projects = makeProjects({}, fs, opened, function (directory, provider) {
      inits.push([directory, provider]);
      return { ok: true, value: { vcs: "git", root: "" } };
    });
    const location = await projects.defaultLocation();
    assert.strictEqual(location, path.join(base, "Scratch Chat Projects"));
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
    // Git is no longer a switch: every project gets its repository.
    assert.strictEqual(made.value.git, true);
    assert.deepStrictEqual(inits, [[path.join(location, "demo"), "git"]]);
  } finally {
    nodeFs.rmSync(base, { recursive: true, force: true });
  }
});

  await check("a project whose git init fails still opens, and says it has no repository", async function () {
  const base = tempRoot();
  try {
    const fs = makeFs(base);
    const opened = [];
    const inits = [];
    const projects = makeProjects({}, fs, opened, function (directory, provider) {
      inits.push([directory, provider]);
      return { ok: false, code: "git.missing", detail: "git not found" };
    });
    const location = path.join(base, "Scratch Chat Projects");
    const made = await projects.create({ name: "demo", location: location });
    assert.ok(made.ok, "create failed: " + JSON.stringify(made));
    assert.strictEqual(made.value.directory, path.join(location, "demo"));
    assert.strictEqual(made.value.git, false, "a missing repository must be reported");
    assert.strictEqual(made.value.warning, "git.missing");
    assert.ok(nodeFs.existsSync(path.join(location, "demo")), "the folder was rolled back");
    assert.strictEqual(opened.length, 1, "the draft did not open");
    assert.strictEqual(opened[0].directory, path.join(location, "demo"));

    // The old `git: false` switch is gone: a caller asking for no repository still gets one.
    const second = await projects.create({ name: "demo2", location: location, git: false });
    assert.ok(second.ok, "second create failed: " + JSON.stringify(second));
    assert.deepStrictEqual(inits[1], [path.join(location, "demo2"), "git"]);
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
