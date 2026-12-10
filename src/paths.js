"use strict";

// Pure path helpers: no host APIs, safe to unit test under Node.
//
// Every platform-dependent rule lives in createPathRules(platform), so the same helpers can be
// exercised for win32, darwin and linux on any machine. The exports at the bottom bind the
// rules of the host platform, which is what callers use.

const RESERVED_WORDS = (function () {
  const words = ["CON", "PRN", "AUX", "NUL"];
  for (let i = 1; i <= 9; i += 1) {
    words.push("COM" + i);
    words.push("LPT" + i);
  }
  return Object.freeze(words);
})();

const RESERVED_SET = new Set(RESERVED_WORDS);

const ILLEGAL_NAME_CHARS = /[<>:"/\\|?*%\u0000-\u001f\u007f]/;

function pad(value, width) {
  let text = String(value);
  while (text.length < width) text = "0" + text;
  return text;
}

function slugify(text) {
  const source = text === null || text === undefined ? "" : String(text);
  const slug = source
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return slug || "chat";
}

function takenFolders(taken) {
  const set = new Set();
  if (!Array.isArray(taken)) return set;
  for (let i = 0; i < taken.length; i += 1) {
    const entry = taken[i];
    if (typeof entry !== "string" || !entry) continue;
    const parts = entry.replace(/\\/g, "/").replace(/\/+$/, "").split("/");
    const name = parts[parts.length - 1];
    if (name) set.add(name.toLowerCase());
  }
  return set;
}

function workspaceName(dateMs, title, taken) {
  let when = new Date();
  if (typeof dateMs === "number" && isFinite(dateMs)) {
    when = new Date(dateMs);
  } else if (dateMs instanceof Date) {
    when = dateMs;
  }
  if (!(when instanceof Date) || isNaN(when.getTime())) when = new Date();

  const day =
    pad(when.getFullYear(), 4) +
    "-" +
    pad(when.getMonth() + 1, 2) +
    "-" +
    pad(when.getDate(), 2);
  const base = day + "-" + slugify(title);

  const used = takenFolders(taken);
  if (!used.has(base.toLowerCase())) return base;
  for (let n = 2; n < 1000; n += 1) {
    const candidate = base + "-" + n;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
  return base + "-999";
}

function isPathText(value) {
  return typeof value === "string" && value.trim() !== "";
}

function isTwoSlash(text) {
  return /^[\\/]{2}/.test(text);
}

function createPathRules(platform) {
  const isWindows = platform === "win32";
  const sep = isWindows ? "\\" : "/";

  // Windows compares names case-insensitively. macOS's default APFS is usually
  // case-insensitive too (and normalises NFC), but it can be formatted case-sensitive, so
  // outside win32 this helper compares exactly: on a default Mac disk "Foo" and "foo" may
  // compare different, which is the safe direction (never conflates two distinct folders).
  function sameSegment(a, b) {
    return isWindows ? a.toLowerCase() === b.toLowerCase() : a === b;
  }

  // Resolves "." and ".." without touching the filesystem. On Windows ".." never climbs above
  // the drive letter or the UNC server/share pair, which is where Windows stops too. POSIX only
  // has "/" as a root, so ".." clamps at the first segment and "//a" collapses to "/a".
  function splitSegments(path) {
    const text = String(path);
    const parts = text.replace(/\\/g, "/").split("/");
    const root = isWindows
      ? /^[a-z]:$/i.test(parts[0] || "")
        ? 1
        : isTwoSlash(text)
          ? 2
          : 0
      : 0;
    const out = [];
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      if (part === "" || part === ".") continue;
      if (part === "..") {
        if (out.length > root) out.pop();
        continue;
      }
      out.push(part);
    }
    return out;
  }

  function isAbsolutePosix(text) {
    return text.startsWith("/");
  }

  function isInsideRoot(root, path) {
    if (!isPathText(root) || !isPathText(path)) return false;
    const base = splitSegments(root);
    const target = splitSegments(path);
    if (base.length === 0) {
      // "/" has no segments, yet it contains every absolute POSIX path.
      if (isWindows) return false;
      return isAbsolutePosix(String(root)) && isAbsolutePosix(String(path)) && target.length > 0;
    }
    if (target.length <= base.length) return false;
    for (let i = 0; i < base.length; i += 1) {
      if (!sameSegment(base[i], target[i])) return false;
    }
    return true;
  }

  function samePath(a, b) {
    if (!isPathText(a) || !isPathText(b)) return false;
    const left = splitSegments(a);
    const right = splitSegments(b);
    if (left.length === 0 || left.length !== right.length) return false;
    for (let i = 0; i < left.length; i += 1) {
      if (!sameSegment(left[i], right[i])) return false;
    }
    return true;
  }

  // A written UNC path (\\server\share) is recognised on every host so Windows-style paths
  // keep their shape; "//share" is only UNC on Windows because POSIX collapses "//" to "/".
  function isUncText(text) {
    return /^[\\]{2}/.test(text) || (isWindows && /^[/]{2}/.test(text));
  }

  /**
   * The folder that contains `path`, or "" when there is none (a drive root, a UNC share
   * root, "/" itself, an empty path). The separators written in `path` are kept, so a Windows
   * path stays Windows. On POSIX the leading "/" is kept: "/home/user" -> "/home", "/home" ->
   * "/", "/" -> "".
   */
  function parentPath(path) {
    if (!isPathText(path)) return "";
    const body = String(path).trim().replace(/[\\/]+$/, "");
    if (body === "") return "";
    const segments = body
      .replace(/\\/g, "/")
      .split("/")
      .filter(function (part) {
        return part !== "";
      });
    const drive = /^[a-z]:$/i.test(segments[0] || "");
    const unc = isUncText(body);
    const rootCount = drive ? 1 : unc ? 2 : 0;
    if (segments.length <= rootCount) return "";

    const parent = segments.slice(0, -1);
    const writtenSep = body.indexOf("\\") >= 0 || body.indexOf("/") < 0 ? "\\" : "/";
    // POSIX absolute paths keep their leading "/"; the same text is relative on Windows.
    if (!isWindows && body.startsWith("/")) {
      return "/" + parent.join(writtenSep);
    }
    if (drive) {
      const rest = parent.slice(1).join(writtenSep);
      return rest === "" ? parent[0] + writtenSep : parent[0] + writtenSep + rest;
    }
    if (unc) {
      const lead = writtenSep === "/" ? "//" : "\\\\";
      const share = lead + parent[0] + writtenSep + parent[1];
      const rest = parent.slice(2).join(writtenSep);
      return rest === "" ? share : share + writtenSep + rest;
    }
    return parent.join(writtenSep);
  }

  // The separator a base path asks for: Windows drive/UNC bases keep "\\", POSIX absolute
  // bases keep "/", and anything else uses the platform separator.
  function baseSeparator(base) {
    if (/^[a-z]:/i.test(base) || /^\\\\/.test(base)) return "\\";
    if (base.startsWith("/")) return isWindows && base.startsWith("//") ? "\\" : "/";
    return sep;
  }

  function joinPath(dir, name) {
    const base = dir === null || dir === undefined ? "" : String(dir);
    const leaf = name === null || name === undefined ? "" : String(name);
    const trimmedBase = base.replace(/[\\/]+$/, "");
    const trimmedLeaf = leaf.replace(/^[\\/]+/, "");
    if (!trimmedLeaf) return trimmedBase || (base ? baseSeparator(base) : "");
    if (!trimmedBase) return base ? baseSeparator(base) + trimmedLeaf : trimmedLeaf;
    return trimmedBase + baseSeparator(trimmedBase) + trimmedLeaf;
  }

  function validateDirectory(path) {
    if (typeof path !== "string" || path.trim() === "") {
      return { ok: false, code: "path.notAbsolute", detail: "path is empty" };
    }
    if (/[*?]/.test(path)) {
      return { ok: false, code: "path.notAbsolute", detail: "path contains wildcards" };
    }
    if (/[\u0000-\u001f]/.test(path)) {
      return { ok: false, code: "path.notAbsolute", detail: "path contains control characters" };
    }
    if (isWindows) {
      const drive = /^[a-z]:[\\/]/i.test(path);
      const unc = /^[\\/]{2}[^\\/]+[\\/]+[^\\/]+/.test(path);
      if (!drive && !unc) {
        return { ok: false, code: "path.notAbsolute", detail: "path is not absolute" };
      }
    } else if (!path.startsWith("/")) {
      return { ok: false, code: "path.notAbsolute", detail: "path is not absolute" };
    }
    return { ok: true, value: path };
  }

  return {
    platform: platform,
    separator: sep,
    sameSegment: sameSegment,
    splitSegments: splitSegments,
    isInsideRoot: isInsideRoot,
    samePath: samePath,
    parentPath: parentPath,
    joinPath: joinPath,
    validateDirectory: validateDirectory,
  };
}

// Names become folder names on every platform, so the name rules are the strict
// cross-platform intersection and do not depend on the host platform:
// - "/" and "\" are separators everywhere; NUL and control characters are invalid everywhere.
// - ":", "*", "?", "<", ">", "|", "%", trailing dots/spaces and the reserved device names
//   (CON, PRN, COM1...) only bite on Windows, but a chat folder made on macOS/Linux can later
//   be opened, copied or synced on Windows, so they are rejected everywhere on purpose.
// Keeping this global also keeps a name valid on one platform valid on the others.
function validateName(name) {
  if (typeof name !== "string") {
    return { ok: false, code: "name.empty", detail: "name is not a string" };
  }
  if (name.trim() === "") {
    return { ok: false, code: "name.empty", detail: "name is empty" };
  }
  if (name.length > 64) {
    return { ok: false, code: "name.tooLong", detail: name.length + " chars" };
  }
  if (ILLEGAL_NAME_CHARS.test(name)) {
    return { ok: false, code: "name.illegalChars", detail: name };
  }
  if (/[ .]$/.test(name)) {
    return { ok: false, code: "name.trailingDotSpace", detail: name };
  }
  const stem = name.split(".")[0].trim().toUpperCase();
  if (RESERVED_SET.has(stem)) {
    return { ok: false, code: "name.reservedWord", detail: name };
  }
  return { ok: true, value: name };
}

// --- host platform configuration -------------------------------------------

// Rune's VM exposes no `process`, so the host platform cannot be read from Node there: it
// starts as process.platform when one exists (tests, tooling) and as "win32" otherwise.
// configurePlatform rebinds it from the host (init.js passes ctx.GetService("App").Platform).
let hostPlatform =
  typeof process !== "undefined" && process && process.platform ? process.platform : "win32";
let hostRules = createPathRules(hostPlatform);

// Name normalisation shared by every source of platform text: Node ("win32", "darwin",
// "linux") and the Rune App service ("windows", "macos", "linux", "web"). Returns null when
// the text names no filesystem platform.
function normalizePlatform(platform) {
  if (typeof platform !== "string") return null;
  const text = platform.trim().toLowerCase();
  if (text === "win32" || text === "windows") return "win32";
  if (text === "darwin" || text === "macos" || text === "mac") return "darwin";
  if (text === "linux") return "linux";
  return null;
}

/**
 * Rebinds the module-level helpers (isInsideRoot, samePath, parentPath, joinPath,
 * validateDirectory) to the rules of `platform`. Call it once, before creating modules that
 * use them. The helpers delegate to the current rules on every call, so references
 * destructured before the call follow the change too.
 *
 * Accepts "win32"/"windows", "darwin"/"macos"/"mac" and "linux". Returns true when the rules
 * changed. "web" and unknown values leave the current rules in place and return false:
 * a browser build has no filesystem platform to pick.
 */
function configurePlatform(platform) {
  const normalized = normalizePlatform(platform);
  if (normalized === null) return false;
  hostPlatform = normalized;
  hostRules = createPathRules(normalized);
  return true;
}

// The platform the module-level helpers currently use, for diagnostics and tests.
function currentPlatform() {
  return hostPlatform;
}

function isInsideRoot(root, path) {
  return hostRules.isInsideRoot(root, path);
}

function samePath(a, b) {
  return hostRules.samePath(a, b);
}

function parentPath(path) {
  return hostRules.parentPath(path);
}

function joinPath(dir, name) {
  return hostRules.joinPath(dir, name);
}

function validateDirectory(path) {
  return hostRules.validateDirectory(path);
}

module.exports = {
  createPathRules: createPathRules,
  configurePlatform: configurePlatform,
  currentPlatform: currentPlatform,
  slugify: slugify,
  workspaceName: workspaceName,
  isInsideRoot: isInsideRoot,
  samePath: samePath,
  joinPath: joinPath,
  parentPath: parentPath,
  validateName: validateName,
  validateDirectory: validateDirectory,
  RESERVED_WORDS: RESERVED_WORDS,
};
