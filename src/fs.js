"use strict";

// Filesystem access through Process.RunAsync only: the Rune plugin VM has no Node
// built-ins. Its require() resolves only registered host modules (@opencode/plugin,
// @opencode/ui) and script-relative files (rune-psychoscript's require.rs), so
// fs/promises and path are not available, and the VM exposes no `process` global.
//
// The platform therefore comes from, in order:
//   1. createFs(Process, { platform }) - init.js can pass ctx.GetService("App").Platform;
//   2. Node's process.platform, in tests and tooling;
//   3. one probe of the host through Process.RunAsync: cmd.exe exists only on Windows,
//      then `uname -s` tells macOS (Darwin) from Linux.
// It is resolved once per createFs instance.
//
// Windows: cmd.exe and robocopy, every command passed as separate arguments, never as
// one string: the host spawns without a shell and applies Windows argv quoting, so a
// single "if exist \"<path>\" ..." string would arrive mangled whenever the path has a
// space (our root is "Scratch Chat"). Split arguments keep the quoted path whole.
//
// POSIX: sh -c with the path as a positional argument ($1), never spliced into the
// script text, so a path can never be read as shell code. That is also why the POSIX
// path guard rejects only control characters: the cmd.exe metacharacters are safe here.
//
// The host quotes each argument, so paths are validated here but not quoted.
// Every path is absolute: callers only work with real locations, and a relative one
// would silently resolve against whatever cwd the shell or robocopy inherits.

const paths = require("./paths.js");

const CMD_TIMEOUT = 30;
const DELETE_TIMEOUT = 120;
const COPY_TIMEOUT = 900;
const GIT_TIMEOUT = 120;

// Characters cmd.exe would expand, split on or treat as a redirection.
const UNSAFE_PATH_WIN = /["%&|^<>\r\n\u0000]/;
// POSIX paths travel as argv entries, never as shell text; control characters stay
// refused as they are in V2's path validation (NUL cannot even be in argv).
const UNSAFE_PATH_POSIX = /[\u0000-\u001f]/;

// Drive (C:\ or C:/) or UNC (\\server). "C:foo" is drive-relative, not absolute.
const ABSOLUTE_PATH_WIN = /^(?:[A-Za-z]:[\\/]|[\\/]{2}[^\\/])/;

// Maps a host or Rune platform name to the branch it runs: "win32", "darwin",
// "linux" (every other POSIX system included) or "web". Null when there is none.
function normalizePlatform(raw) {
  const value = String(raw === null || raw === undefined ? "" : raw)
    .trim()
    .toLowerCase();
  if (!value) return null;
  if (value === "win32" || value === "windows" || value === "win") return "win32";
  if (value === "darwin" || value === "macos" || value === "mac" || value === "osx") return "darwin";
  if (value === "web") return "web";
  // linux, freebsd, openbsd, sunos, aix... all run the POSIX branch.
  return "linux";
}

function isWindows(platform) {
  return platform === "win32";
}

function checkPath(path, platform) {
  if (typeof path !== "string" || path === "") {
    return { ok: false, code: "path.illegal", detail: "path must be a non-empty string" };
  }
  const unsafe = isWindows(platform) ? UNSAFE_PATH_WIN : UNSAFE_PATH_POSIX;
  if (unsafe.test(path)) {
    return {
      ok: false,
      code: "path.illegal",
      detail: isWindows(platform)
        ? "path contains characters a command line would reinterpret"
        : "path contains control characters",
    };
  }
  return { ok: true, value: path };
}

// checkPath plus the absolute requirement: no shell must ever see a relative path.
// Windows needs a drive or UNC root; POSIX needs a leading "/".
function checkAbsolute(path, platform) {
  const checked = checkPath(path, platform);
  if (!checked.ok) return checked;
  const absolute = isWindows(platform)
    ? ABSOLUTE_PATH_WIN.test(checked.value)
    : checked.value.charAt(0) === "/";
  if (!absolute) {
    return {
      ok: false,
      code: "path.notAbsolute",
      detail: "path is not absolute: " + checked.value,
    };
  }
  return checked;
}

// The volume root of an absolute Windows path: "C:\" for a drive,
// "\\server\share" for a UNC share. Used to refuse deleting a whole volume.
function volumeRoot(path) {
  if (/^[A-Za-z]:/.test(path)) return path.slice(0, 2) + "\\";
  const unc = /^[\\/]{2}([^\\/]+)[\\/]+([^\\/]+)/.exec(path);
  if (unc) return "\\\\" + unc[1] + "\\" + unc[2];
  return null;
}

// Resolves "." and ".." on a POSIX path without touching the disk. ".." at the
// root stays at the root, as the kernel resolves it.
function normalizePosix(path) {
  const parts = [];
  const segments = String(path).split("/");
  for (let i = 0; i < segments.length; i += 1) {
    const segment = segments[i];
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      parts.pop();
      continue;
    }
    parts.push(segment);
  }
  return "/" + parts.join("/");
}

// Whether the path resolves to the root of a volume: a drive or UNC share on
// Windows, "/" on POSIX (so "//", "/./" and "/tmp/.." are all refused).
function isRootPath(value, platform) {
  if (isWindows(platform)) {
    const root = volumeRoot(value);
    return !!root && paths.samePath(root, value);
  }
  return normalizePosix(value) === "/";
}

// A trailing separator is removed for a directory check, except that the POSIX
// root stays "/" (on Windows a bare drive stays drive-relative, as it always was).
function stripTrailing(path, platform) {
  if (typeof path !== "string") return path;
  const stripped = path.replace(/[\\/]+$/, "");
  if (!isWindows(platform) && stripped === "" && path.charAt(0) === "/") return "/";
  return stripped;
}

// Joins a base with path fragments using the separators of the selected platform,
// independent of the host running this script.
function joinFor(platform, base) {
  const sep = isWindows(platform) ? "\\" : "/";
  let out = String(base);
  for (let i = 2; i < arguments.length; i += 1) {
    const leaf = String(arguments[i]).replace(/^[\\/]+/, "");
    if (!leaf) continue;
    if (out === "") out = leaf;
    else if (/[\\/]$/.test(out)) out += leaf;
    else out += sep + leaf;
  }
  return out;
}

function outputText(out) {
  if (!out) return "";
  return String((out.stderr || "") + (out.stdout || "")).trim();
}

// A captured environment value, or null. Windows' `echo %VAR%` prints the name back
// when unset, and quotes the value sometimes; POSIX `printf` prints it verbatim.
function cleanEnv(raw, platform) {
  let value = String(raw === null || raw === undefined ? "" : raw);
  if (isWindows(platform)) {
    value = value.trim();
    if (!value) return null;
    if (value.charAt(0) === "%") return null;
    if (/^echo is (on|off)\.?$/i.test(value)) return null;
    if (value.length > 1 && value.charAt(0) === '"' && value.charAt(value.length - 1) === '"') {
      value = value.slice(1, -1);
    }
  } else {
    value = value.replace(/\r?\n$/, "");
    if (!value) return null;
  }
  if (value.length > 1) value = value.replace(/[\\/]+$/, "");
  return value || null;
}

function createFs(Process, options) {
  const settings = typeof options === "string" ? { platform: options } : options || {};
  const hinted = normalizePlatform(settings.platform);

  const service =
    Process && typeof Process.RunAsync === "function"
      ? Process
      : {
          RunAsync: function () {
            return Promise.resolve({
              ok: false,
              code: undefined,
              stdout: "",
              stderr: "",
              error: "Process service unavailable",
              timedOut: false,
            });
          },
        };

  async function exec(spec) {
    try {
      const out = await service.RunAsync(spec);
      if (out) return out;
      return { ok: false, code: undefined, stdout: "", stderr: "", error: "no output", timedOut: false };
    } catch (err) {
      return {
        ok: false,
        code: undefined,
        stdout: "",
        stderr: "",
        error: String((err && err.message) || err),
        timedOut: false,
      };
    }
  }

  // Resolves the OS once. The Rune VM has no process object, so without a hint the
  // only way to ask is the Process service: a successful cmd.exe proves Windows,
  // then uname names the POSIX system. `win32` stays the default if nothing answers.
  async function detectPlatform() {
    const host =
      typeof process !== "undefined" && process && process.platform ? process.platform : null;
    if (host) return normalizePlatform(host);
    const probe = await exec({ program: "cmd.exe", args: ["/c", "exit", "0"], timeout: CMD_TIMEOUT });
    if (probe && probe.code === 0) return "win32";
    const uname = await exec({ program: "uname", args: ["-s"], timeout: CMD_TIMEOUT });
    const name = String((uname && uname.stdout) || "").trim().toLowerCase();
    if (name === "darwin") return "darwin";
    if (name) return "linux";
    return "win32";
  }

  let platformValue = hinted || null;
  let platformPending = null;

  async function currentPlatform() {
    if (platformValue) return platformValue;
    if (!platformPending) {
      platformPending = detectPlatform()
        .then(function (value) {
          platformValue = value;
          return value;
        })
        .catch(function () {
          return "win32";
        });
    }
    return platformPending;
  }

  // `if exist <path> (echo 1) else (echo 0)`, one argument per token.
  function existArgs(path) {
    return ["/c", "if", "exist", path, "(echo", "1)", "else", "(echo", "0)"];
  }

  async function envValue(name, platform) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) return null;
    if (isWindows(platform)) {
      const out = await exec({
        program: "cmd.exe",
        args: ["/c", "echo", "%" + name + "%"],
        timeout: CMD_TIMEOUT,
      });
      return cleanEnv(out && out.stdout, platform);
    }
    const out = await exec({
      program: "sh",
      args: ["-c", 'printf %s "$' + name + '"'],
      timeout: CMD_TIMEOUT,
    });
    return cleanEnv(out && out.stdout, platform);
  }

  async function detectAppData(platform) {
    if (isWindows(platform)) {
      const local = await envValue("LOCALAPPDATA", platform);
      if (local) return local;
      const profile = await envValue("USERPROFILE", platform);
      return profile ? joinFor(platform, profile, "AppData", "Local") : null;
    }
    const home = await envValue("HOME", platform);
    if (platform === "darwin") {
      return home ? joinFor(platform, home, "Library", "Application Support") : null;
    }
    // The XDG spec only honors an absolute XDG_DATA_HOME; a relative one is ignored.
    const xdg = await envValue("XDG_DATA_HOME", platform);
    if (xdg && xdg.charAt(0) === "/") return xdg;
    return home ? joinFor(platform, home, ".local", "share") : null;
  }

  let appData;
  let appDataPending = null;

  async function localAppData() {
    if (appData !== undefined) return appData;
    if (!appDataPending) {
      const platform = await currentPlatform();
      appDataPending = detectAppData(platform)
        .then(function (value) {
          if (value) appData = value;
          return value;
        })
        .catch(function () {
          return null;
        });
    }
    try {
      return await appDataPending;
    } finally {
      appDataPending = null;
    }
  }

  async function exists(path) {
    const platform = await currentPlatform();
    const checked = checkAbsolute(path, platform);
    if (!checked.ok) return false;
    if (isWindows(platform)) {
      const out = await exec({
        program: "cmd.exe",
        args: existArgs(checked.value),
        timeout: CMD_TIMEOUT,
      });
      return !!out && out.code === 0 && String(out.stdout || "").trim() === "1";
    }
    const out = await exec({
      program: "sh",
      args: ["-c", 'test -e "$1"', "sh", checked.value],
      timeout: CMD_TIMEOUT,
    });
    return !!out && out.code === 0;
  }

  async function isDirectory(path) {
    const platform = await currentPlatform();
    const checked = checkAbsolute(stripTrailing(path, platform), platform);
    if (!checked.ok) return false;
    if (isWindows(platform)) {
      // A trailing separator is what makes `if exist` answer for a folder only.
      const out = await exec({
        program: "cmd.exe",
        args: existArgs(checked.value + "\\"),
        timeout: CMD_TIMEOUT,
      });
      return !!out && out.code === 0 && String(out.stdout || "").trim() === "1";
    }
    const out = await exec({
      program: "sh",
      args: ["-c", 'test -d "$1"', "sh", checked.value],
      timeout: CMD_TIMEOUT,
    });
    return !!out && out.code === 0;
  }

  // An existing directory with no entries at all (hidden ones included). A file, a
  // missing path or an unreadable one reads as false: only a folder that can hold a
  // copy is "empty".
  async function isEmpty(directory) {
    const platform = await currentPlatform();
    const checked = checkAbsolute(directory, platform);
    if (!checked.ok) return false;
    if (!(await isDirectory(checked.value))) return false;
    if (isWindows(platform)) {
      const out = await exec({
        program: "cmd.exe",
        args: ["/c", "dir", "/b", "/a", checked.value],
        timeout: CMD_TIMEOUT,
      });
      return !!out && out.code === 0 && String(out.stdout || "").trim() === "";
    }
    // -A lists hidden entries too, and any entry prints at least one byte, so an
    // exactly empty answer means an empty directory. ls is POSIX; find's -quit is not.
    const out = await exec({
      program: "sh",
      args: ["-c", 'ls -A "$1"', "sh", checked.value],
      timeout: CMD_TIMEOUT,
    });
    return !!out && out.code === 0 && String(out.stdout || "") === "";
  }

  async function mkdirs(path) {
    const platform = await currentPlatform();
    const checked = checkAbsolute(path, platform);
    if (!checked.ok) return checked;
    if (await exists(path)) {
      if (await isDirectory(path)) return { ok: true, value: undefined };
      return { ok: false, code: "path.exists", detail: path + " is not a directory" };
    }
    const out = isWindows(platform)
      ? await exec({ program: "cmd.exe", args: ["/c", "mkdir", checked.value], timeout: CMD_TIMEOUT })
      : await exec({ program: "sh", args: ["-c", 'mkdir -p "$1"', "sh", checked.value], timeout: CMD_TIMEOUT });
    if (out && out.code === 0) return { ok: true, value: undefined };
    // A concurrent creator counts as success; anything else is a write failure.
    if ((await exists(path)) && (await isDirectory(path))) {
      return { ok: true, value: undefined };
    }
    return {
      ok: false,
      code: "path.notWritable",
      detail: outputText(out) || "mkdir failed",
    };
  }

  async function removeTree(path) {
    const platform = await currentPlatform();
    const checked = checkAbsolute(path, platform);
    if (!checked.ok) return checked;
    // Never `rd /s /q C:\` (or a whole UNC share), never `rm -rf /`: the plugin only
    // deletes folders it owns. The POSIX check resolves "." and "..", so "/tmp/.." is
    // caught too, and the Windows check does the same through paths.samePath.
    if (isRootPath(checked.value, platform)) {
      return {
        ok: false,
        code: "delete.failed",
        detail: "refusing to remove a filesystem root: " + checked.value,
      };
    }
    if (!(await exists(path))) return { ok: true, value: undefined };
    const out = isWindows(platform)
      ? await exec({
          program: "cmd.exe",
          args: ["/c", "rd", "/s", "/q", checked.value],
          timeout: DELETE_TIMEOUT,
        })
      : await exec({
          program: "sh",
          args: ["-c", 'rm -rf "$1"', "sh", checked.value],
          timeout: DELETE_TIMEOUT,
        });
    if (out && out.code === 0) return { ok: true, value: undefined };
    const detail =
      outputText(out) || (isWindows(platform) ? "rd exited " : "rm exited ") + String(out && out.code);
    if (/being used|in use|en uso|siendo utilizad|busy/i.test(detail)) {
      return { ok: false, code: "delete.locked", detail: detail };
    }
    return { ok: false, code: "delete.failed", detail: detail };
  }

  async function copyTree(src, dst) {
    const platform = await currentPlatform();
    // Paths travel as arguments on both platforms, so no shell quoting; validation still applies.
    const from = checkAbsolute(src, platform);
    if (!from.ok) return from;
    const to = checkAbsolute(dst, platform);
    if (!to.ok) return to;
    // The destination must be missing or an empty directory: a copy merges into an
    // existing tree and would replace same-named files. Windows' robocopy gets /XN /XO
    // /XC below so even a file created between these guards and the copy is skipped.
    if (await exists(to.value)) {
      if (!(await isDirectory(to.value))) {
        return { ok: false, code: "path.notDirectory", detail: to.value + " is not a directory" };
      }
      if (!(await isEmpty(to.value))) {
        return { ok: false, code: "target.exists", detail: to.value + " already exists and is not empty" };
      }
    }
    if (isWindows(platform)) {
      const out = await exec({
        program: "robocopy",
        args: [
          from.value,
          to.value,
          "/E",
          "/COPY:DAT",
          "/R:2",
          "/W:1",
          "/XN",
          "/XO",
          "/XC",
          "/NFL",
          "/NDL",
          "/NJH",
          "/NJS",
        ],
        timeout: COPY_TIMEOUT,
      });
      const code = out && out.code;
      // Robocopy documents 0-7 as success (8+ is a real error, reported below).
      if (typeof code === "number" && code >= 0 && code <= 7) {
        return { ok: true, value: undefined };
      }
      // Robocopy is the Windows optimization: the only stock copier with per-file
      // no-clobber flags. When it cannot start at all (a stripped-down Windows
      // without it on PATH), fall back to xcopy so the copy still happens. xcopy has
      // no no-clobber switch, so there only the guards above protect an existing
      // file: same destination rules, weaker protection in the race window.
      // A robocopy that ran and failed is a real error and is never retried.
      if (
        code === undefined &&
        /not found|enoent|no such file/i.test(String((out && out.error) || ""))
      ) {
        const fallback = await exec({
          program: "cmd.exe",
          args: ["/c", "xcopy", from.value, to.value, "/E", "/I", "/H", "/K", "/Y"],
          timeout: COPY_TIMEOUT,
        });
        const fallbackCode = fallback && fallback.code;
        // xcopy 1 means "no files copied, no failure" (an empty source tree).
        if (fallbackCode === 0 || fallbackCode === 1) return { ok: true, value: undefined };
        return {
          ok: false,
          code: "copy.failed",
          detail:
            "robocopy unavailable; xcopy " +
            (outputText(fallback) || "exited " + String(fallbackCode)),
        };
      }
      if (typeof code === "number" && code >= 8) {
        const text = outputText(out);
        return {
          ok: false,
          code: "copy.failed",
          detail: "robocopy exit " + code + (text ? ": " + text : ""),
        };
      }
      return {
        ok: false,
        code: "copy.failed",
        detail: (out && out.error) || outputText(out) || "robocopy did not start",
      };
    }
    // cd first: a missing source must not leave a half-made destination behind.
    // cp -n keeps a file that appears in the race window instead of replacing it.
    const out = await exec({
      program: "sh",
      args: ["-c", 'cd "$1" && mkdir -p "$2" && cp -R -p -n . "$2"', "sh", from.value, to.value],
      timeout: COPY_TIMEOUT,
    });
    if (out && out.code === 0) return { ok: true, value: undefined };
    return {
      ok: false,
      code: "copy.failed",
      detail: outputText(out) || "cp exited " + String(out && out.code),
    };
  }

  function gitMissing(out) {
    const error = out && out.error ? String(out.error) : "";
    return error && /not found|enoent|no such file/i.test(error) ? error : "";
  }

  async function gitInit(dir) {
    const platform = await currentPlatform();
    const checked = checkAbsolute(dir, platform);
    if (!checked.ok) return checked;
    let out = await exec({
      program: "git",
      args: ["init", "-b", "main"],
      cwd: checked.value,
      timeout: GIT_TIMEOUT,
    });
    const missing = gitMissing(out);
    if (missing) return { ok: false, code: "git.missing", detail: missing };
    // Git older than 2.28 has no -b: it prints its usage and exits 129. Retry the
    // plain command once so an old git still gets a repository (on its default branch).
    if ((!out || out.code !== 0) && /unknown (switch|option)|usage: git init|invalid option/i.test(outputText(out))) {
      out = await exec({
        program: "git",
        args: ["init"],
        cwd: checked.value,
        timeout: GIT_TIMEOUT,
      });
      const retryMissing = gitMissing(out);
      if (retryMissing) return { ok: false, code: "git.missing", detail: retryMissing };
    }
    if (!out || out.code !== 0) {
      return {
        ok: false,
        code: "git.failed",
        detail:
          (out && out.error ? String(out.error) : "") ||
          outputText(out) ||
          "git init did not exit cleanly",
      };
    }
    return { ok: true, value: undefined };
  }

  async function isGitRepo(dir) {
    const platform = await currentPlatform();
    const checked = checkAbsolute(dir, platform);
    if (!checked.ok) return false;
    const out = await exec({
      program: "git",
      args: ["-C", checked.value, "rev-parse", "--git-dir"],
      timeout: GIT_TIMEOUT,
    });
    return !!out && out.code === 0;
  }

  return {
    localAppData: localAppData,
    exists: exists,
    isDirectory: isDirectory,
    isEmpty: isEmpty,
    mkdirs: mkdirs,
    removeTree: removeTree,
    copyTree: copyTree,
    gitInit: gitInit,
    isGitRepo: isGitRepo,
  };
}

module.exports = { createFs: createFs };