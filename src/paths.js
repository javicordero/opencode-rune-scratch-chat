"use strict";

// Pure path helpers: no host APIs, safe to unit test under Node.

const PLATFORM =
  typeof process !== "undefined" && process && process.platform
    ? process.platform
    : "win32";
const IS_WIN = PLATFORM === "win32";
const SEP = IS_WIN ? "\\" : "/";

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

function isTwoSlash(text) {
  return /^[\\/]{2}/.test(text);
}

// Resolves "." and ".." without touching the filesystem. ".." never climbs above the
// drive letter or the UNC server/share pair, which is where Windows stops too.
function splitSegments(path) {
  const text = String(path);
  const parts = text.replace(/\\/g, "/").split("/");
  const root =
    /^[a-z]:$/i.test(parts[0] || "") ? 1 : isTwoSlash(text) ? 2 : 0;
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

function sameSegment(a, b) {
  return IS_WIN ? a.toLowerCase() === b.toLowerCase() : a === b;
}

function isPathText(value) {
  return typeof value === "string" && value.trim() !== "";
}

function isInsideRoot(root, path) {
  if (!isPathText(root) || !isPathText(path)) return false;
  const base = splitSegments(root);
  const target = splitSegments(path);
  if (base.length === 0 || target.length <= base.length) return false;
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

function joinPath(dir, name) {
  const base = dir === null || dir === undefined ? "" : String(dir);
  const leaf = name === null || name === undefined ? "" : String(name);
  const trimmedBase = base.replace(/[\\/]+$/, "");
  const trimmedLeaf = leaf.replace(/^[\\/]+/, "");
  if (!trimmedLeaf) return trimmedBase || (base ? SEP : "");
  if (!trimmedBase) {
    return /^[\\/]+$/.test(base) ? SEP + trimmedLeaf : trimmedLeaf;
  }
  return trimmedBase + SEP + trimmedLeaf;
}

// The folder that contains `path`, or "" when there is none (a drive root, a UNC share root,
// an empty path). The separators written in `path` are kept, so a Windows path stays Windows.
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
  const unc = isTwoSlash(body);
  const rootCount = drive ? 1 : unc ? 2 : 0;
  if (segments.length <= rootCount) return "";

  const parent = segments.slice(0, -1);
  const sep = body.indexOf("\\") >= 0 || body.indexOf("/") < 0 ? "\\" : "/";
  if (drive) {
    const rest = parent.slice(1).join(sep);
    return rest === "" ? parent[0] + sep : parent[0] + sep + rest;
  }
  if (unc) {
    const lead = sep === "/" ? "//" : "\\\\";
    const share = lead + parent[0] + sep + parent[1];
    const rest = parent.slice(2).join(sep);
    return rest === "" ? share : share + sep + rest;
  }
  return parent.join(sep);
}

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
  const drive = /^[a-z]:[\\/]/i.test(path);
  const unc = /^[\\/]{2}[^\\/]+[\\/]+[^\\/]+/.test(path);
  if (!drive && !unc) {
    return { ok: false, code: "path.notAbsolute", detail: "path is not absolute" };
  }
  return { ok: true, value: path };
}

module.exports = {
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
