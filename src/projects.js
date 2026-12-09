// Start New Project: validate a target folder, create it once, always give it a repository.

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

  // Creates exactly one new folder under an existing parent, runs `git init` in it (the
  // server's `/api/vcs/init`, so no shell and its vcs cache stays right), then opens the draft.
  // A repository that cannot be made costs the folder nothing: the project still opens and the
  // caller says it has no Git.
  async function create(input) {
    const spec = input || {};

    const target = await checkTarget(spec);
    if (!target.ok) return target;

    const { directory, exists } = target.value;
    if (exists) return fail("name.exists", directory);

    const made = await fs.mkdirs(directory);
    if (!made.ok) return fail("path.notWritable", directory);

    const vcs = await sdk.initVcs(directory, "git");
    Layout.OpenDraft({ directory });
    if (!vcs.ok) {
      // Non-blocking: the folder and its draft are what the user asked for. The code rides
      // back so the UI can say the project has no repository.
      return ok({ directory, git: false, warning: vcs.code || "git.failed" });
    }
    return ok({ directory, git: true });
  }

  return { defaultLocation, checkTarget, create };
}

module.exports = { createProjects };
