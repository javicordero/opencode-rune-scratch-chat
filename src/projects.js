// Start New Project: validate a target folder, create it once, always give it a repository.

"use strict";

const paths = require("./paths");

// The built-in parent keeps no space ("Scratch-Chat-Projects"), unlike the workspace root: a
// folder the plugin proposes is easier to type and to quote.
const DEFAULT_PARENT = "Scratch-Chat-Projects";

// Result helpers: modules return codes, never sentences.
function ok(value) {
  return { ok: true, value };
}

function fail(code, detail) {
  const result = { ok: false, code };
  if (detail !== undefined && detail !== null) result.detail = String(detail);
  return result;
}

// A failed Result from a validator keeps both halves: the UI translates the code, the detail is
// the untranslated debug text (which path, which character).
function carry(result) {
  return result && result.detail !== undefined ? fail(result.code, result.detail) : fail(result.code);
}

function createProjects({ sdk, fs, state, Layout }) {
  // Structural, not the complete Settings: this flow only reads root, location and initGit. A store
  // that refuses the read is the defaults, never a thrown dialog.
  function safeSettings() {
    try {
      const current = state.settings();
      return current && typeof current === "object" ? current : {};
    } catch (e) {
      return {};
    }
  }

  // The configured root, when it is a real folder the dialog can start from. A relative or
  // wildcard path is rejected by the shared validator, and an unreadable or missing one reads as
  // absent: the dialog then falls back instead of opening on a path it cannot use.
  async function usableRoot(root) {
    if (typeof root !== "string" || root.trim() === "") return null;
    const valid = paths.validateDirectory(root);
    if (!valid.ok) return null;
    try {
      return (await fs.isDirectory(valid.value)) ? valid.value : null;
    } catch (e) {
      return null;
    }
  }

  // Suggested destination for new projects. The scratch root is never suggested: it is one
  // project already, so a project made at or under it would not be a project of its own. The
  // saved choice wins when it is a real path outside the root, then the root's parent, then a
  // default under LOCALAPPDATA (dropped too if it happens to sit inside the root). The default is
  // never persisted; only the settings page writes `root` (and, in older data, `location`).
  async function defaultLocation() {
    const settings = safeSettings();
    const rootText = typeof settings.root === "string" ? settings.root.trim() : "";
    const saved = typeof settings.location === "string" ? settings.location.trim() : "";
    if (
      saved !== "" &&
      paths.validateDirectory(saved).ok &&
      (rootText === "" || (!paths.samePath(rootText, saved) && !paths.isInsideRoot(rootText, saved)))
    ) {
      return saved;
    }
    const root = await usableRoot(rootText);
    if (root) {
      const parent = paths.parentPath(root);
      if (parent !== "") return parent;
    }
    const base = await fs.localAppData();
    if (!base) return null;
    const fallback = paths.joinPath(base, DEFAULT_PARENT);
    if (rootText !== "" && (paths.samePath(rootText, fallback) || paths.isInsideRoot(rootText, fallback))) {
      return null;
    }
    return fallback;
  }

  // The built-in default parent is created on demand: the dialog cannot enable its confirm while
  // the parent is missing, and asking the user to create %LOCALAPPDATA%\Scratch-Chat-Projects by
  // hand would defeat "one click". A location the user picked is never created here: the path is
  // compared with samePath against the default, so only that exact folder is made.
  async function ensureDefaultParent(location) {
    if (await fs.exists(location)) return true;
    const base = await fs.localAppData();
    if (!base) return false;
    if (!paths.samePath(location, paths.joinPath(base, DEFAULT_PARENT))) return false;
    const made = await fs.mkdirs(location);
    if (made && made.ok) return true;
    return fs.exists(location);
  }

  // Pure validation plus the two existence facts the dialog needs: parent present, folder free.
  // A folder that already exists is not an error; the caller decides.
  async function checkTarget(input) {
    const spec = input || {};

    const name = paths.validateName(spec.name);
    if (!name.ok) return carry(name);

    const location = paths.validateDirectory(spec.location);
    if (!location.ok) return carry(location);

    const directory = paths.joinPath(location.value, name.value);

    if (!(await ensureDefaultParent(location.value))) {
      return fail("path.notWritable", location.value);
    }
    const exists = await fs.exists(directory);

    return ok({ directory, exists });
  }

  // Creates exactly one new folder under an existing parent, initializes its repository, then
  // opens the draft. Git runs locally in the folder first (no shell); the server's `vcs.init` is
  // the fallback because it also registers the project. A repository that cannot be made costs
  // the folder nothing: the project still opens and the caller says why it has no Git.
  async function create(input) {
    const spec = input || {};

    const target = await checkTarget(spec);
    if (!target.ok) return carry(target);

    const { directory, exists } = target.value;
    if (exists) return fail("name.exists", directory);

    const made = await fs.mkdirs(directory);
    if (!made.ok) return fail("path.notWritable", directory);

    let git = false;
    let warning;
    let warningDetail;
    // Off means off: no local git and no server vcs call, and no warning either (the user asked
    // for it). Anything but an explicit false keeps the default of initializing.
    if (safeSettings().initGit !== false) {
      let localDetail;
      try {
        const local = await fs.gitInit(directory);
        if (local && local.ok) {
          git = true;
        } else if (local && local.detail !== undefined && local.detail !== null) {
          localDetail = String(local.detail);
        }
      } catch (cause) {
        localDetail = cause && cause.message ? String(cause.message) : String(cause);
      }
      if (!git) {
        try {
          const vcs = await sdk.initVcs(directory, "git");
          if (vcs && vcs.ok) {
            // "already" (409: the folder already sits inside a repository) is success here.
            git = true;
          } else {
            // Non-blocking: the folder and its draft are what the user asked for. The local
            // reason says more (git missing, git's output) than the server's code.
            warning = "git.failed";
            const detail = localDetail || (vcs && vcs.detail) || (vcs && vcs.code);
            if (detail !== undefined && detail !== null && detail !== "") warningDetail = String(detail);
          }
        } catch (cause) {
          warning = "git.failed";
          const detail = localDetail || (cause && cause.message ? String(cause.message) : String(cause));
          if (detail !== undefined && detail !== null && detail !== "") warningDetail = String(detail);
        }
      }
    }

    try {
      Layout.OpenDraft({ directory });
    } catch (e) {
      // The folder exists; a host refusal to open a tab must not look like a failed create.
    }

    if (warning === undefined) return ok({ directory, git });
    return warningDetail === undefined
      ? ok({ directory, git, warning })
      : ok({ directory, git, warning, warningDetail });
  }

  return { defaultLocation, checkTarget, create };
}

module.exports = { createProjects };
