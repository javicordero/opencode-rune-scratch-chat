// Start New Project: validate a target folder, create it once, optionally git init.

"use strict";

const paths = require("./paths");

// Result helpers: modules return codes, never sentences.
function ok(value) {
  return { ok: true, value };
}

function fail(code, detail) {
  const result = { ok: false, code };
  if (detail !== undefined && detail !== null) result.detail = String(detail);
  return result;
}

function createProjects({ sdk, fs, state, Layout }) {
  // Suggested destination for new projects: the saved choice, else a default under LOCALAPPDATA.
  // The default is never persisted; only the settings page writes `location`.
  async function defaultLocation() {
    const settings = state.settings() || {};
    if (settings.location) return settings.location;
    const base = await fs.localAppData();
    if (!base) return null;
    return paths.joinPath(base, "Scratch Chat Projects");
  }

  // The built-in default parent is created on demand: the dialog cannot enable its confirm while
  // the parent is missing, and asking the user to create %LOCALAPPDATA%\Scratch Chat Projects by
  // hand would defeat "one click". A location the user picked is never created here.
  async function ensureDefaultParent(location) {
    if (await fs.exists(location)) return true;
    const base = await fs.localAppData();
    if (!base) return false;
    if (!paths.samePath(location, paths.joinPath(base, "Scratch Chat Projects"))) return false;
    const made = await fs.mkdirs(location);
    if (made && made.ok) return true;
    return fs.exists(location);
  }

  // Pure validation plus the two existence facts the dialog needs: parent present, folder free.
  // A folder that already exists is not an error; the caller decides.
  async function checkTarget(input) {
    const spec = input || {};

    const name = paths.validateName(spec.name);
    if (!name.ok) return fail(name.code);

    const location = paths.validateDirectory(spec.location);
    if (!location.ok) return fail(location.code);

    const directory = paths.joinPath(location.value, name.value);

    if (!(await ensureDefaultParent(location.value))) {
      return fail("path.notWritable", location.value);
    }
    const exists = await fs.exists(directory);

    return ok({ directory, exists });
  }

  // Creates exactly one new folder under an existing parent, then opens its draft.
  async function create(input) {
    const spec = input || {};

    const target = await checkTarget(spec);
    if (!target.ok) return target;

    const { directory, exists } = target.value;
    if (exists) return fail("name.exists", directory);

    const made = await fs.mkdirs(directory);
    if (!made.ok) return fail("path.notWritable", directory);

    if (spec.git) {
      const vcs = await sdk.initVcs(directory, "git");
      if (!vcs.ok) {
        // Roll back only the folder this call created, then report whether it is really gone.
        const removed = await fs.removeTree(directory);
        const left = removed.ok ? await fs.exists(directory) : true;
        const why = vcs.detail || vcs.code || "init failed";
        return fail("git.failed", left ? why + "; folder left at " + directory : why);
      }
    }

    Layout.OpenDraft({ directory });
    return ok({ directory });
  }

  return { defaultLocation, checkTarget, create };
}

module.exports = { createProjects };
