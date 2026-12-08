"use strict";

// Scratch chat lifecycle: the workspace root and the per-conversation folders inside it.
// Every exported function returns a Result (see ARCH §4.1) and never throws.

const paths = require("./paths");

// Name attempts before giving up on finding a free folder name.
const MAX_NAME_ATTEMPTS = 50;

function createWorkspaces(deps) {
  const options = deps || {};
  const sdk = options.sdk;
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

  // The directory the server reports for a session Result; tolerant of the shapes the API uses.
  function reportedDirectory(result) {
    if (!result || result.ok !== true || !result.value) return null;
    const v = result.value;
    if (typeof v !== "object") return null;
    const candidates = [
      v.directory,
      v.location && v.location.directory,
      v.path && v.path.directory,
      v.workspace && v.workspace.directory,
    ];
    for (const candidate of candidates) {
      if (typeof candidate === "string" && candidate.length > 0) return candidate;
    }
    return null;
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

  // Resolves the root (settings or default), creates it, and guarantees a repository in it.
  async function ensureRoot() {
    let root = null;
    try {
      const settings = safeSettings();
      if (settings && typeof settings.root === "string" && settings.root) root = settings.root;

      if (!root) {
        const base = await fs.localAppData();
        if (!base) return { ok: false, code: "root.unavailable" };
        root = paths.joinPath(base, "Scratch Chat");
        try {
          state.updateSettings({ root });
        } catch (e) {
          // Persisting is best effort; the resolved root still works for this call.
        }
      }

      let existed = true;
      try {
        existed = await fs.exists(root);
      } catch (e) {
        existed = false;
      }

      const made = failure(await fs.mkdirs(root), "path.notWritable");
      if (made) return made;
      const created = !existed;
      // Only a root that exists is worth remembering for the synchronous entry points.
      lastRoot = root;

      let git = false;
      try {
        git = await fs.isGitRepo(root);
      } catch (e) {
        git = false;
      }
      if (!git) {
        const init = failure(await fs.gitInit(root), "git.failed");
        if (init) return init;
        try {
          git = await fs.isGitRepo(root);
        } catch (e) {
          git = false;
        }
        if (!git) return { ok: false, code: "git.failed" };
      }

      return { ok: true, value: { root, created, git } };
    } catch (e) {
      return { ok: false, code: "path.notWritable", detail: e && String(e) };
    }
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

  // Moves a session that lives at the root itself into a fresh subfolder of the root.
  async function adopt(session) {
    try {
      const provided = session && typeof session === "object" ? session : null;
      const ensured = await ensureRoot();
      if (!ensured.ok) return ensured;
      const root = ensured.value.root;
      const live = provided && Sessions && typeof Sessions.Get === "function"
        ? Sessions.Get(provided.id) || provided
        : provided;
      if (!live || typeof live.id !== "string" || live.id.length === 0) {
        return { ok: false, code: "adopted.nothing" };
      }
      if (typeof live.directory !== "string" || !paths.samePath(root, live.directory)) {
        return { ok: false, code: "adopted.nothing" };
      }
      if (live.busy) return { ok: false, code: "adopted.nothing" };

      const picked = await pickDirectory(root, typeof live.title === "string" ? live.title : "");
      if (!picked.ok) return picked;
      const directory = picked.value;

      const made = failure(await fs.mkdirs(directory), "path.notWritable");
      if (made) return made;

      const moved = failure(await sdk.moveSession(live.id, directory), "move.failed");
      if (moved) return moved;

      // Trust the server's answer, never the request we sent.
      const check = await sdk.getSession(live.id);
      const reported = reportedDirectory(check);
      if (!reported || !paths.samePath(reported, directory)) {
        const detail = check && check.ok === false
          ? "getSession failed: " + (check.code || "") + " " + (check.detail || "")
          : "session reports " + (reported || "no directory");
        // Keep the new folder: the session may already point at it.
        return { ok: false, code: "move.failed", detail };
      }

      return { ok: true, value: { directory } };
    } catch (e) {
      return { ok: false, code: "move.failed", detail: e && String(e) };
    }
  }

  // Deletes a conversation's session and folder. Never outside the root, never the root.
  async function remove(sessionId, directory) {
    try {
      const ensured = await ensureRoot();
      if (!ensured.ok) return ensured;
      const root = ensured.value.root;

      if (typeof directory !== "string" || directory.length === 0) {
        return { ok: false, code: "path.notAbsolute" };
      }
      if (!paths.isInsideRoot(root, directory) || paths.samePath(root, directory)) {
        return { ok: false, code: "path.notAbsolute" };
      }

      if (typeof sessionId === "string" && sessionId.length > 0) {
        let live = null;
        if (Sessions && typeof Sessions.Get === "function") {
          try {
            live = Sessions.Get(sessionId);
          } catch (e) {
            live = null;
          }
        }
        if (live && live.busy) return { ok: false, code: "session.busy" };

        const deleted = await sdk.deleteSession(sessionId);
        if (deleted && deleted.ok === false && deleted.code !== "session.notFound") {
          // Touching nothing keeps the folder and the session consistent for a retry.
          return { ok: false, code: deleted.code || "delete.failed", detail: deleted.detail };
        }

        // Best effort: a location that stays loaded only means the folder stays locked.
        try {
          await sdk.unloadLocation(directory);
        } catch (e) {
          // Ignored on purpose.
        }
      }

      const removed = await fs.removeTree(directory);
      if (removed && removed.ok === false) {
        if (removed.code === "delete.locked") {
          try {
            state.addPendingDelete(directory);
          } catch (e) {
            // Bookkeeping is best effort.
          }
          return { ok: false, code: "delete.locked", detail: removed.detail };
        }
        return { ok: false, code: removed.code || "delete.failed", detail: removed.detail };
      }

      try {
        state.clearPendingDelete(directory);
      } catch (e) {
        // Bookkeeping is best effort.
      }
      return { ok: true, value: null };
    } catch (e) {
      return { ok: false, code: "delete.failed", detail: e && String(e) };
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

  return { ensureRoot, newScratchChat, adopt, remove, open, list };
}

module.exports = { createWorkspaces };
