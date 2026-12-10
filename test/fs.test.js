"use strict";

// Tests for src/fs.js against the real Windows shell: the host's Process service is
// replaced with a small spawn-based stub, so cmd.exe, robocopy and git run for real.
// Rune's fs drives cmd.exe/robocopy with Windows paths, so those tests only run on Windows.

const assert = require("node:assert/strict");
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");

const { createFs } = require("../src/fs.js");

const WINDOWS_ONLY =
  process.platform === "win32" ? false : "Rune's fs.js drives cmd.exe and robocopy (Windows only)";

// The host contract this plugin relies on: RunAsync({program, args, cwd, timeout})
// resolves (never rejects) with {ok, code, stdout, stderr, error, timedOut}.
function spawnProcess(spec) {
  return new Promise((resolve) => {
    const child = spawn(spec.program, spec.args || [], {
      cwd: spec.cwd,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (err) => {
      resolve({ ok: false, code: undefined, stdout, stderr, error: err.message, timedOut: false });
    });
    child.on("close", (code) => {
      resolve({ ok: code === 0, code, stdout, stderr, error: undefined, timedOut: false });
    });
  });
}

const io = createFs({ RunAsync: spawnProcess });

// Every test works inside one private temp folder, removed when the file finishes.
let sandbox;

before(async () => {
  sandbox = await fs.mkdtemp(path.join(os.tmpdir(), "scratch-fs-"));
});

after(async () => {
  if (sandbox) await fs.rm(sandbox, { recursive: true, force: true });
});

function at(name) {
  return path.join(sandbox, name);
}

function expectCode(result, expected) {
  assert.ok(result, "no Result returned");
  assert.strictEqual(result.ok, false, "expected a failure, got " + JSON.stringify(result));
  assert.strictEqual(
    result.code,
    expected,
    "expected code " + expected + ", got " + JSON.stringify(result)
  );
}

function gitAvailable() {
  const probe = spawnSync("git", ["--version"], { encoding: "utf8" });
  return probe.status === 0;
}

test("isEmpty: only an existing empty directory", { skip: WINDOWS_ONLY }, async () => {
  const empty = at("empty-dir");
  assert.strictEqual((await io.mkdirs(empty)).ok, true);
  assert.strictEqual(await io.isEmpty(empty), true);
  assert.strictEqual(await io.isEmpty(empty + "\\"), true);

  await fs.writeFile(path.join(empty, "file.txt"), "x");
  assert.strictEqual(await io.isEmpty(empty), false);

  assert.strictEqual(await io.isEmpty(at("missing")), false);
  const file = at("empty-check.txt");
  await fs.writeFile(file, "x");
  assert.strictEqual(await io.isEmpty(file), false);
});

test("copyTree: copies a nested tree and never replaces a file", { skip: WINDOWS_ONLY }, async () => {
  const from = at("copy-from");
  const to = at("copy-to");
  await fs.mkdir(path.join(from, "sub", "deep"), { recursive: true });
  await fs.writeFile(path.join(from, "top.txt"), "top");
  await fs.writeFile(path.join(from, "sub", "mid.txt"), "mid");
  await fs.writeFile(path.join(from, "sub", "deep", "leaf.txt"), "leaf");

  assert.strictEqual((await io.copyTree(from, to)).ok, true);
  assert.strictEqual(await fs.readFile(path.join(to, "top.txt"), "utf8"), "top");
  assert.strictEqual(await fs.readFile(path.join(to, "sub", "mid.txt"), "utf8"), "mid");
  assert.strictEqual(await fs.readFile(path.join(to, "sub", "deep", "leaf.txt"), "utf8"), "leaf");

  // A second copy onto the same destination is refused and leaves it untouched.
  await fs.writeFile(path.join(from, "top.txt"), "changed");
  expectCode(await io.copyTree(from, to), "target.exists");
  assert.strictEqual(await fs.readFile(path.join(to, "top.txt"), "utf8"), "top");

  // A destination occupied by a file is not a directory.
  const file = at("copy-dest.txt");
  await fs.writeFile(file, "x");
  expectCode(await io.copyTree(from, file), "path.notDirectory");

  // A missing source is a robocopy failure, not an overwrite.
  expectCode(await io.copyTree(at("copy-missing"), at("copy-to-missing")), "copy.failed");
});

test("copyTree: reuses an existing empty destination", { skip: WINDOWS_ONLY }, async () => {
  const from = at("copy-from-empty");
  const to = at("copy-to-empty");
  await fs.mkdir(from, { recursive: true });
  await fs.writeFile(path.join(from, "new.txt"), "new");
  assert.strictEqual((await io.mkdirs(to)).ok, true);

  assert.strictEqual((await io.copyTree(from, to)).ok, true);
  assert.strictEqual(await fs.readFile(path.join(to, "new.txt"), "utf8"), "new");

  // It has an entry now: the next copy is refused.
  expectCode(await io.copyTree(from, to), "target.exists");
});

test("removeTree: deletes a tree, ignores missing paths, refuses volume roots", { skip: WINDOWS_ONLY }, async () => {
  const dir = at("remove-me");
  await fs.mkdir(path.join(dir, "sub"), { recursive: true });
  await fs.writeFile(path.join(dir, "sub", "file.txt"), "x");

  assert.strictEqual((await io.removeTree(dir)).ok, true);
  assert.strictEqual(await io.exists(dir), false);
  assert.strictEqual((await io.removeTree(dir)).ok, true);

  // The drive root, however it is spelled, is refused before rd ever runs.
  const root = path.parse(sandbox).root;
  expectCode(await io.removeTree(root), "delete.failed");
  expectCode(await io.removeTree(root + "Users\\.."), "delete.failed");

  // A UNC share root is refused the same way (nothing is contacted).
  expectCode(await io.removeTree("\\\\server\\share"), "delete.failed");
  expectCode(await io.removeTree("\\\\server\\share\\folder\\.."), "delete.failed");
});

test("relative paths are rejected, never resolved against the cwd", { skip: WINDOWS_ONLY }, async () => {
  assert.strictEqual(await io.exists("relative\\path"), false);
  assert.strictEqual(await io.isDirectory("relative\\path"), false);
  expectCode(await io.mkdirs("relative\\path"), "path.notAbsolute");
  expectCode(await io.copyTree("relative", at("rel-copy")), "path.notAbsolute");
  expectCode(await io.copyTree(at("copy-from"), "relative"), "path.notAbsolute");
  expectCode(await io.removeTree("relative"), "path.notAbsolute");
  expectCode(await io.removeTree("C:relative"), "path.notAbsolute");
  expectCode(await io.gitInit("relative"), "path.notAbsolute");
});

test("cmd metacharacters are still path.illegal", { skip: WINDOWS_ONLY }, async () => {
  expectCode(await io.mkdirs("C:\\bad%path"), "path.illegal");
  expectCode(await io.removeTree('C:\\bad"path'), "path.illegal");
});

test("gitInit: creates .git on main and re-initializes", { skip: WINDOWS_ONLY }, async (t) => {
  if (!gitAvailable()) {
    t.skip("git is not available on this machine");
    return;
  }
  const dir = at("git-repo");
  assert.strictEqual((await io.mkdirs(dir)).ok, true);
  assert.strictEqual((await io.gitInit(dir)).ok, true);
  assert.strictEqual(await io.isDirectory(path.join(dir, ".git")), true);

  // The branch is the contract, not whatever init.defaultBranch says.
  const branch = spawnSync("git", ["symbolic-ref", "--short", "HEAD"], { cwd: dir, encoding: "utf8" });
  assert.strictEqual(branch.stdout.trim(), "main");

  assert.strictEqual((await io.gitInit(dir)).ok, true);
  assert.strictEqual(await io.isGitRepo(dir), true);
});

test("gitInit: retries without -b when git does not support it", { skip: WINDOWS_ONLY }, async () => {
  const calls = [];
  const legacyGit = createFs({
    RunAsync: async (spec) => {
      calls.push(spec.args.join(" "));
      if (spec.args.includes("-b")) {
        return {
          ok: false,
          code: 129,
          stdout: "",
          stderr: "error: unknown switch `b'\nusage: git init [-q | --quiet]",
          error: undefined,
          timedOut: false,
        };
      }
      return {
        ok: true,
        code: 0,
        stdout: "Initialized empty Git repository",
        stderr: "",
        error: undefined,
        timedOut: false,
      };
    },
  });

  const result = await legacyGit.gitInit(at("legacy-git"));
  assert.strictEqual(result.ok, true);
  assert.deepEqual(calls, ["init -b main", "init"]);
});

test("gitInit: a git that cannot start is git.missing", { skip: WINDOWS_ONLY }, async () => {
  const noGit = createFs({
    RunAsync: async () => ({
      ok: false,
      code: undefined,
      stdout: "",
      stderr: "",
      error: "spawn git ENOENT",
      timedOut: false,
    }),
  });
  expectCode(await noGit.gitInit(at("no-git")), "git.missing");
});
