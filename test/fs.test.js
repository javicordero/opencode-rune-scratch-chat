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

// ---------------------------------------------------------------------------------------
// POSIX twins: the same filesystem contract, driven through sh instead of cmd.exe/robocopy.
// They skip on Windows (the Windows branch runs there) and run on macOS/Linux.

const IS_WINDOWS = process.platform === "win32";
const POSIX_ONLY = IS_WINDOWS ? "the POSIX branch needs sh (macOS/Linux)" : false;

test("posix isEmpty: only an existing empty directory", { skip: POSIX_ONLY }, async () => {
  const empty = at("posix-empty-dir");
  assert.strictEqual((await io.mkdirs(empty)).ok, true);
  assert.strictEqual(await io.isEmpty(empty), true);
  assert.strictEqual(await io.isEmpty(empty + "/"), true);

  await fs.writeFile(path.join(empty, "file.txt"), "x");
  assert.strictEqual(await io.isEmpty(empty), false);

  assert.strictEqual(await io.isEmpty(at("posix-missing")), false);
  const file = at("posix-empty-check.txt");
  await fs.writeFile(file, "x");
  assert.strictEqual(await io.isEmpty(file), false);
});

test("posix copyTree: copies a nested tree and never replaces a file", { skip: POSIX_ONLY }, async () => {
  const from = at("posix-copy-from");
  const to = at("posix-copy-to");
  await fs.mkdir(path.join(from, "sub", "deep"), { recursive: true });
  await fs.writeFile(path.join(from, "top.txt"), "top");
  await fs.writeFile(path.join(from, ".hidden"), "hidden");
  await fs.writeFile(path.join(from, "sub", "mid.txt"), "mid");
  await fs.writeFile(path.join(from, "sub", "deep", "leaf.txt"), "leaf");

  assert.strictEqual((await io.copyTree(from, to)).ok, true);
  assert.strictEqual(await fs.readFile(path.join(to, "top.txt"), "utf8"), "top");
  assert.strictEqual(await fs.readFile(path.join(to, ".hidden"), "utf8"), "hidden");
  assert.strictEqual(await fs.readFile(path.join(to, "sub", "mid.txt"), "utf8"), "mid");
  assert.strictEqual(await fs.readFile(path.join(to, "sub", "deep", "leaf.txt"), "utf8"), "leaf");

  // A second copy onto the same destination is refused and leaves it untouched.
  await fs.writeFile(path.join(from, "top.txt"), "changed");
  expectCode(await io.copyTree(from, to), "target.exists");
  assert.strictEqual(await fs.readFile(path.join(to, "top.txt"), "utf8"), "top");

  // A destination occupied by a file is not a directory.
  const file = at("posix-copy-dest.txt");
  await fs.writeFile(file, "x");
  expectCode(await io.copyTree(from, file), "path.notDirectory");

  // A missing source fails without leaving a half-made destination behind.
  expectCode(await io.copyTree(at("posix-copy-missing"), at("posix-copy-to-missing")), "copy.failed");
  assert.strictEqual(
    await io.exists(at("posix-copy-to-missing")),
    false,
    "a failed copy left a destination behind"
  );
});

test("posix copyTree: reuses an existing empty destination", { skip: POSIX_ONLY }, async () => {
  const from = at("posix-copy-from-empty");
  const to = at("posix-copy-to-empty");
  await fs.mkdir(from, { recursive: true });
  await fs.writeFile(path.join(from, "new.txt"), "new");
  assert.strictEqual((await io.mkdirs(to)).ok, true);

  assert.strictEqual((await io.copyTree(from, to)).ok, true);
  assert.strictEqual(await fs.readFile(path.join(to, "new.txt"), "utf8"), "new");

  // It has an entry now: the next copy is refused.
  expectCode(await io.copyTree(from, to), "target.exists");
});

test("posix removeTree: deletes a tree and ignores missing paths", { skip: POSIX_ONLY }, async () => {
  const dir = at("posix-remove-me");
  await fs.mkdir(path.join(dir, "sub"), { recursive: true });
  await fs.writeFile(path.join(dir, "sub", "file.txt"), "x");

  assert.strictEqual((await io.removeTree(dir)).ok, true);
  assert.strictEqual(await io.exists(dir), false);
  assert.strictEqual((await io.removeTree(dir)).ok, true);
});

test("posix paths with shell metacharacters are handled literally", { skip: POSIX_ONLY }, async () => {
  const dir = at("meta %\"$&;'");
  assert.strictEqual((await io.mkdirs(dir)).ok, true);
  assert.strictEqual(await io.isDirectory(dir), true);
  assert.strictEqual(await io.isEmpty(dir), true);
  assert.strictEqual((await io.removeTree(dir)).ok, true);
});

test("posix relative paths are rejected, never resolved against the cwd", { skip: POSIX_ONLY }, async () => {
  assert.strictEqual(await io.exists("relative/path"), false);
  assert.strictEqual(await io.isDirectory("relative/path"), false);
  expectCode(await io.mkdirs("relative/path"), "path.notAbsolute");
  expectCode(await io.copyTree("relative", at("posix-rel-copy")), "path.notAbsolute");
  expectCode(await io.copyTree(at("posix-copy-from"), "relative"), "path.notAbsolute");
  expectCode(await io.removeTree("relative"), "path.notAbsolute");
  expectCode(await io.removeTree("C:relative"), "path.notAbsolute");
  expectCode(await io.gitInit("relative"), "path.notAbsolute");
});

test("posix gitInit: creates .git on main and re-initializes", { skip: POSIX_ONLY }, async (t) => {
  if (!gitAvailable()) {
    t.skip("git is not available on this machine");
    return;
  }
  const dir = at("posix-git-repo");
  assert.strictEqual((await io.mkdirs(dir)).ok, true);
  assert.strictEqual((await io.gitInit(dir)).ok, true);
  assert.strictEqual(await io.isDirectory(path.join(dir, ".git")), true);

  // The branch is the contract, not whatever init.defaultBranch says.
  const branch = spawnSync("git", ["symbolic-ref", "--short", "HEAD"], { cwd: dir, encoding: "utf8" });
  assert.strictEqual(branch.stdout.trim(), "main");

  assert.strictEqual((await io.gitInit(dir)).ok, true);
  assert.strictEqual(await io.isGitRepo(dir), true);
});

// ---------------------------------------------------------------------------------------
// Platform selection, injected: no real shell runs, so these pass on every host.

function fakeProcess(respond) {
  const calls = [];
  return {
    calls: calls,
    RunAsync: async (spec) => {
      calls.push(spec);
      return respond(spec);
    },
  };
}

function envProcess(values) {
  return fakeProcess((spec) => {
    const command = (spec.args || []).join(" ");
    const match = /\$([A-Za-z_][A-Za-z0-9_]*)/.exec(command) || /%([A-Za-z_][A-Za-z0-9_]*)%/.exec(command);
    const value = match ? values[match[1]] : undefined;
    return { ok: true, code: 0, stdout: value || "", stderr: "", timedOut: false };
  });
}

test("platform selection: the injected platform picks sh or cmd.exe", async () => {
  const posix = fakeProcess(() => ({ ok: true, code: 0, stdout: "", stderr: "", timedOut: false }));
  assert.strictEqual(await createFs(posix, { platform: "linux" }).exists("/tmp/x"), true);
  assert.strictEqual(posix.calls[0].program, "sh");
  assert.deepStrictEqual(posix.calls[0].args, ["-c", 'test -e "$1"', "sh", "/tmp/x"]);

  const win = fakeProcess(() => ({ ok: true, code: 0, stdout: "1\r\n", stderr: "", timedOut: false }));
  assert.strictEqual(await createFs(win, { platform: "windows" }).exists("C:\\tmp"), true);
  assert.strictEqual(win.calls[0].program, "cmd.exe");
});

test("platform selection: absoluteness follows the injected platform", async () => {
  const none = {
    RunAsync: async () => {
      throw new Error("the process must not run");
    },
  };
  expectCode(await createFs(none, { platform: "linux" }).mkdirs("C:\\tmp"), "path.notAbsolute");
  expectCode(await createFs(none, { platform: "windows" }).mkdirs("/tmp/x"), "path.notAbsolute");
});

test("platform selection: metacharacters are illegal only where cmd.exe reads them", async () => {
  const sh = fakeProcess(() => ({ ok: true, code: 0, stdout: "", stderr: "", timedOut: false }));
  assert.strictEqual(await createFs(sh, { platform: "linux" }).exists('/tmp/100% "&;'), true);
  expectCode(await createFs(sh, { platform: "windows" }).mkdirs("C:\\100%"), "path.illegal");
  expectCode(await createFs(sh, { platform: "linux" }).mkdirs("/tmp/bad\u0001path"), "path.illegal");
});

test("localAppData: the base follows the injected platform", async () => {
  assert.strictEqual(
    await createFs(envProcess({ HOME: "/Users/me" }), { platform: "macos" }).localAppData(),
    "/Users/me/Library/Application Support"
  );
  assert.strictEqual(
    await createFs(envProcess({ HOME: "/home/me", XDG_DATA_HOME: "/custom/data" }), { platform: "linux" }).localAppData(),
    "/custom/data"
  );
  assert.strictEqual(
    await createFs(envProcess({ HOME: "/home/me" }), { platform: "linux" }).localAppData(),
    "/home/me/.local/share"
  );
  // A relative XDG_DATA_HOME is ignored, as the XDG spec requires.
  assert.strictEqual(
    await createFs(envProcess({ HOME: "/home/me", XDG_DATA_HOME: "relative/data" }), { platform: "linux" }).localAppData(),
    "/home/me/.local/share"
  );
  assert.strictEqual(
    await createFs(envProcess({ LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local" }), { platform: "windows" }).localAppData(),
    "C:\\Users\\me\\AppData\\Local"
  );
  assert.strictEqual(
    await createFs(envProcess({ USERPROFILE: "C:\\Users\\me" }), { platform: "windows" }).localAppData(),
    "C:\\Users\\me\\AppData\\Local"
  );
});

test("removeTree: refuses a filesystem root before running anything", async () => {
  const none = {
    RunAsync: async () => {
      throw new Error("a root delete reached the process service");
    },
  };
  expectCode(await createFs(none, { platform: "linux" }).removeTree("/"), "delete.failed");
  expectCode(await createFs(none, { platform: "linux" }).removeTree("//"), "delete.failed");
  expectCode(await createFs(none, { platform: "linux" }).removeTree("/tmp/.."), "delete.failed");
  expectCode(await createFs(none, { platform: "windows" }).removeTree("C:\\"), "delete.failed");
  expectCode(await createFs(none, { platform: "windows" }).removeTree("C:\\folder\\.."), "delete.failed");
  expectCode(await createFs(none, { platform: "windows" }).removeTree("\\\\server\\share"), "delete.failed");
});

test("copyTree: robocopy is tried first and xcopy only covers a missing robocopy", async () => {
  const programs = [];
  const withFallback = fakeProcess((spec) => {
    programs.push(spec.program);
    if (spec.program === "robocopy") {
      return { ok: false, code: undefined, stdout: "", stderr: "", error: "spawn robocopy ENOENT", timedOut: false };
    }
    if (spec.program === "cmd.exe" && (spec.args || []).includes("xcopy")) {
      return { ok: true, code: 0, stdout: "1 File(s) copied", stderr: "", timedOut: false };
    }
    return { ok: true, code: 0, stdout: "0", stderr: "", timedOut: false };
  });
  assert.strictEqual((await createFs(withFallback, { platform: "windows" }).copyTree("C:\\from", "C:\\to")).ok, true);
  assert.ok(programs.includes("robocopy"));
  assert.ok(programs.includes("cmd.exe"));

  // A robocopy that ran and failed (exit 8) is a real error: no xcopy retry.
  const commands = [];
  const realError = fakeProcess((spec) => {
    commands.push(spec.program + " " + (spec.args || []).join(" "));
    if (spec.program === "robocopy") {
      return { ok: false, code: 8, stdout: "", stderr: "ERROR 5 (0x00000005) Access is denied.", timedOut: false };
    }
    return { ok: true, code: 0, stdout: "0", stderr: "", timedOut: false };
  });
  expectCode(await createFs(realError, { platform: "windows" }).copyTree("C:\\from", "C:\\to"), "copy.failed");
  assert.strictEqual(commands.filter((c) => c.startsWith("robocopy ")).length, 1);
  assert.strictEqual(commands.some((c) => c.includes("xcopy")), false);
});
