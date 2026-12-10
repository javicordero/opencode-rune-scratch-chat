"use strict";

// Scratch chat lifecycle: the workspace root and the per-conversation folders inside it.
// Every exported function returns a Result (see ARCH §4.1) and never throws.

const paths = require("./paths");

// Name attempts before giving up on finding a free folder name.
const MAX_NAME_ATTEMPTS = 50;

function createWorkspaces(deps) {
  const options = deps || {};
  const fs = options.fs;
  const state = options.state;
  const Layout = options.Layout;
  const Sessions = options.Sessions;
  const now = typeof options.now === "function" ? options.now : Date.now;

  // Last root this instance resolved. Lets the synchronous entry points (open, list) work
  // before settings carry a root; settings always win when they do.
  let lastRoot = null;

  function safeSettings() {
    try {
      const s = state.settings();
      return s && typeof s === "object" ? s : null;
    } catch (e) {
      return null;
    }
  }

  function currentRoot() {
    const settings = safeSettings();
    if (settings && typeof settings.root === "string" && settings.root) return settings.root;
    return lastRoot;
  }

  // Normalises a dependency Result into an error Result, or null when it succeeded.
  function failure(result, fallbackCode) {
    if (!result || result.ok !== true) {
      return {
        ok: false,
        code: (result && result.code) || fallbackCode,
        detail: result && result.detail,
      };
    }
    return null;
  }

  function draftSpec(directory, prompt) {
    const spec = { directory };
    if (typeof prompt === "string" && prompt.length > 0) spec.prompt = prompt;
    return spec;
  }

  // Picks the first free "<YYYY-MM-DD>-<slug>" folder under root, probing the disk per candidate.
  async function pickDirectory(root, text) {
    const seed = typeof text === "string" ? text : "";
    const stamp = now();
    const taken = [];
    for (let attempt = 0; attempt < MAX_NAME_ATTEMPTS; attempt++) {
      const name = paths.workspaceName(stamp, seed, taken);
      if (typeof name !== "string" || name.length === 0) return { ok: false, code: "name.empty" };
      const candidate = paths.joinPath(root, name);
      // Defensive: a name must stay a direct child of the root.
      if (!paths.isInsideRoot(root, candidate) || paths.samePath(root, candidate)) {
        taken.push(name);
        continue;
      }
      let present = false;
      try {
        present = await fs.exists(candidate);
      } catch (e) {
        present = false;
      }
      if (!present) return { ok: true, value: candidate };
      taken.push(name);
    }
    return { ok: false, code: "name.exists" };
  }

  // One root check at a time: a second caller joins the run already in flight instead of
  // racing it (two git inits on the same folder, one persist overwriting the other).
  let rootInFlight = null;

  // Resolves the root (settings or default), creates it, and guarantees a repository in it.
  async function ensureRootOnce() {
    let root = null;
    try {
      const settings = safeSettings();
      if (settings && typeof settings.root === "string" && settings.root) root = settings.root;

      // Only the default root is persisted; an explicit one is the user's own value.
      const fromDefault = !root;
      if (!root) {
        const base = await fs.localAppData();
        if (!base) return { ok: false, code: "root.unavailable" };
        root = paths.joinPath(base, "Scratch Chat");
      }

      let existed = true;
      try {
        existed = await fs.exists(root);
      } catch (e) {
        existed = false;
      }

      const made = failure(await fs.mkdirs(root), "path.notWritable");
      if (made) return { ok: false, code: made.code || "path.notWritable", detail: root };
      const created = !existed;
      // Persist the default only after the folder exists: a failed mkdir must not leave a
      // stored root that later runs trust. Best effort; the root still works for this call.
      if (fromDefault) {
        try {
          state.updateSettings({ root });
        } catch (e) {
          // Ignored on purpose.
        }
      }
      // Only a root that exists is worth remembering for the synchronous entry points.
      lastRoot = root;

      // The root needs its own .git: isGitRepo alone also accepts an ancestor repository,
      // which would leave the root without one and group its chats under another project.
      let hasGit = false;
      try {
        hasGit = await fs.exists(paths.joinPath(root, ".git"));
      } catch (e) {
        hasGit = false;
      }

      let git = hasGit;
      if (!hasGit) {
        const init = failure(await fs.gitInit(root), "git.failed");
        if (init) return { ok: false, code: init.code || "git.failed", detail: root };
        // Keep the post-init verification: trust the disk, not the init call.
        try {
          git = await fs.isGitRepo(root);
        } catch (e) {
          git = false;
        }
        if (!git) return { ok: false, code: "git.failed", detail: root };
      }

      return { ok: true, value: { root, created, git } };
    } catch (e) {
      return { ok: false, code: "path.notWritable", detail: root || (e && String(e)) };
    }
  }

  // Single-flight wrapper: every concurrent caller shares one execution of ensureRootOnce.
  function ensureRoot() {
    if (rootInFlight) return rootInFlight;
    const run = ensureRootOnce();
    rootInFlight = run;
    const clear = function () {
      if (rootInFlight === run) rootInFlight = null;
    };
    // Both arms: a rejection must clear the slot without becoming an unhandled rejection.
    void run.then(clear, clear);
    return run;
  }

  // Creates a conversation folder and opens the native draft in it. No session, no files.
  async function newScratchChat(opts) {
    const input = opts || {};
    const title = typeof input.title === "string" ? input.title : "";
    const prompt = typeof input.prompt === "string" ? input.prompt : "";
    try {
      const ensured = await ensureRoot();
      if (!ensured.ok) return ensured;
      const root = ensured.value.root;

      const picked = await pickDirectory(root, prompt || title || "");
      if (!picked.ok) return picked;
      const directory = picked.value;

      const made = failure(await fs.mkdirs(directory), "path.notWritable");
      if (made) return made;

      try {
        Layout.OpenDraft(draftSpec(directory, prompt));
      } catch (e) {
        // The folder exists; a host refusal to open a tab must not look like a failed create.
      }
      return { ok: true, value: { directory, sessionId: null } };
    } catch (e) {
      return { ok: false, code: "path.notWritable", detail: e && String(e) };
    }
  }

  // Opens a draft in an existing conversation folder. Synchronous: called from handlers.
  function open(directory, prompt) {
    try {
      if (typeof directory !== "string" || directory.length === 0) return;
      const root = currentRoot();
      if (!root) return;
      if (!paths.isInsideRoot(root, directory) && !paths.samePath(root, directory)) return;
      Layout.OpenDraft(draftSpec(directory, prompt));
    } catch (e) {
      // Fail soft: a refused tab is not an error the caller can act on.
    }
  }

  function folderName(directory) {
    const parts = String(directory).split(/[\\/]+/).filter(function (p) { return p.length > 0; });
    return parts.length ? parts[parts.length - 1] : String(directory);
  }

  // Cached read of the sessions inside the root. Never throws, never touches the disk.
  function list() {
    try {
      if (!Sessions || typeof Sessions.List !== "function") return [];
      const root = currentRoot();
      if (!root) return [];

      let all = [];
      try {
        all = Sessions.List() || [];
      } catch (e) {
        return [];
      }

      const rows = [];
      for (const session of all) {
        if (!session || typeof session !== "object") continue;
        if (typeof session.directory !== "string" || session.directory.length === 0) continue;
        const atRoot = paths.samePath(root, session.directory);
        const inside = atRoot || paths.isInsideRoot(root, session.directory);
        if (!inside) continue;
        rows.push({ session, directory: session.directory, inside: true, atRoot });
      }

      rows.sort(function (a, b) {
        const fa = folderName(a.directory).toLowerCase();
        const fb = folderName(b.directory).toLowerCase();
        if (fa !== fb) return fa < fb ? -1 : 1;
        const ta = (a.session.title || "").toLowerCase();
        const tb = (b.session.title || "").toLowerCase();
        if (ta !== tb) return ta < tb ? -1 : 1;
        return 0;
      });
      return rows;
    } catch (e) {
      return [];
    }
  }

  return { ensureRoot, newScratchChat, open, list };
}

module.exports = { createWorkspaces };
