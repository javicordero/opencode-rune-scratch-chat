"use strict";

// Filesystem access through Process.RunAsync only: the workspace file APIs are
// confined to the active workspace and our root lives outside it.
//
// Every cmd.exe command is passed as separate arguments, never as one string:
// the host spawns without a shell and applies Windows argv quoting, so a single
// "if exist \"<path>\" ..." string would arrive mangled whenever the path has a
// space (our root is "Scratch Chat"). Split arguments keep the quoted path whole.
//
// The host quotes each argument, so paths are validated here but not quoted.

const PLATFORM =
  typeof process !== "undefined" && process && process.platform
    ? process.platform
    : "win32";
const IS_WIN = PLATFORM === "win32";

const CMD_TIMEOUT = 30;
const DELETE_TIMEOUT = 120;
const COPY_TIMEOUT = 900;
const GIT_TIMEOUT = 120;

// Characters cmd.exe would expand, split on or treat as a redirection.
const UNSAFE_PATH = /["%&|^<>\r\n\u0000]/;

function checkPath(path) {
  if (typeof path !== "string" || path === "") {
    return { ok: false, code: "path.illegal", detail: "path must be a non-empty string" };
  }
  if (UNSAFE_PATH.test(path)) {
    return {
      ok: false,
      code: "path.illegal",
      detail: "path contains characters a command line would reinterpret",
    };
  }
  return { ok: true, value: path };
}

function outputText(out) {
  if (!out) return "";
  return String((out.stderr || "") + (out.stdout || "")).trim();
}

function cleanEnv(raw) {
  let value = String(raw || "").trim();
  if (!value) return null;
  // `echo %VAR%` prints the name back when the variable is unset.
  if (value.charAt(0) === "%") return null;
  if (/^echo is (on|off)\.?$/i.test(value)) return null;
  if (value.length > 1 && value.charAt(0) === '"' && value.charAt(value.length - 1) === '"') {
    value = value.slice(1, -1);
  }
  return value ? value.replace(/[\\/]+$/, "") : null;
}

function createFs(Process) {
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

  // `if exist <path> (echo 1) else (echo 0)`, one argument per token.
  function existArgs(path) {
    return ["/c", "if", "exist", path, "(echo", "1)", "else", "(echo", "0)"];
  }

  let appData;
  let appDataPending = null;

  async function envValue(name) {
    if (IS_WIN) {
      const out = await exec({
        program: "cmd.exe",
        args: ["/c", "echo", "%" + name + "%"],
        timeout: CMD_TIMEOUT,
      });
      return cleanEnv(out && out.stdout);
    }
    const out = await exec({
      program: "sh",
      args: ["-c", 'printf %s "$' + name + '"'],
      timeout: CMD_TIMEOUT,
    });
    return cleanEnv(out && out.stdout);
  }

  async function detectAppData() {
    if (!IS_WIN) return envValue("HOME");
    const local = await envValue("LOCALAPPDATA");
    if (local) return local;
    const profile = await envValue("USERPROFILE");
    return profile ? profile + "\\AppData\\Local" : null;
  }

  async function localAppData() {
    if (appData !== undefined) return appData;
    if (!appDataPending) {
      appDataPending = detectAppData()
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
    const checked = checkPath(path);
    if (!checked.ok) return false;
    const out = await exec({
      program: "cmd.exe",
      args: existArgs(checked.value),
      timeout: CMD_TIMEOUT,
    });
    return !!out && out.code === 0 && String(out.stdout || "").trim() === "1";
  }

  async function isDirectory(path) {
    const stripped = typeof path === "string" ? path.replace(/[\\/]+$/, "") : path;
    const checked = checkPath(stripped);
    if (!checked.ok) return false;
    // A trailing separator is what makes `if exist` answer for a folder only.
    const out = await exec({
      program: "cmd.exe",
      args: existArgs(checked.value + "\\"),
      timeout: CMD_TIMEOUT,
    });
    return !!out && out.code === 0 && String(out.stdout || "").trim() === "1";
  }

  async function mkdirs(path) {
    const checked = checkPath(path);
    if (!checked.ok) return checked;
    if (await exists(path)) {
      if (await isDirectory(path)) return { ok: true, value: undefined };
      return { ok: false, code: "path.exists", detail: path + " is not a directory" };
    }
    const out = await exec({
      program: "cmd.exe",
      args: ["/c", "mkdir", checked.value],
      timeout: CMD_TIMEOUT,
    });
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
    const checked = checkPath(path);
    if (!checked.ok) return checked;
    if (!(await exists(path))) return { ok: true, value: undefined };
    const out = await exec({
      program: "cmd.exe",
      args: ["/c", "rd", "/s", "/q", checked.value],
      timeout: DELETE_TIMEOUT,
    });
    if (out && out.code === 0) return { ok: true, value: undefined };
    const detail = outputText(out) || "rd exited " + String(out && out.code);
    if (/being used|in use|en uso|siendo utilizad/i.test(detail)) {
      return { ok: false, code: "delete.locked", detail: detail };
    }
    return { ok: false, code: "delete.failed", detail: detail };
  }

  async function copyTree(src, dst) {
    // Robocopy takes paths as arguments, so no shell quoting; validation still applies.
    const from = checkPath(src);
    if (!from.ok) return from;
    const to = checkPath(dst);
    if (!to.ok) return to;
    const out = await exec({
      program: "robocopy",
      args: [
        from.value,
        to.value,
        "/E",
        "/COPY:DAT",
        "/R:2",
        "/W:1",
        "/NFL",
        "/NDL",
        "/NJH",
        "/NJS",
      ],
      timeout: COPY_TIMEOUT,
    });
    const code = out && out.code;
    if (typeof code === "number" && code >= 0 && code <= 7) {
      return { ok: true, value: undefined };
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

  async function gitInit(dir) {
    const checked = checkPath(dir);
    if (!checked.ok) return checked;
    const out = await exec({
      program: "git",
      args: ["init"],
      cwd: checked.value,
      timeout: GIT_TIMEOUT,
    });
    const error = out && out.error ? String(out.error) : "";
    if (error && /not found|enoent|no such file/i.test(error)) {
      return { ok: false, code: "git.missing", detail: error };
    }
    if (!out || out.code !== 0) {
      return {
        ok: false,
        code: "git.failed",
        detail: error || outputText(out) || "git init did not exit cleanly",
      };
    }
    return { ok: true, value: undefined };
  }

  async function isGitRepo(dir) {
    const checked = checkPath(dir);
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
    mkdirs: mkdirs,
    removeTree: removeTree,
    copyTree: copyTree,
    gitInit: gitInit,
    isGitRepo: isGitRepo,
  };
}

module.exports = { createFs: createFs };