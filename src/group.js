"use strict";

// Renames the scratch root's project to a stable group name, exactly once.
// The rename must never fight a name the user set later, so a project we already
// renamed once is left alone even when its name no longer matches.

const paths = require("./paths");

/** The project name every scratch chat group shows. */
const GROUP_NAME = "Scratch Chats";

function createGroup(deps) {
  const options = deps || {};
  const sdk = options.sdk;
  const state = options.state;
  const workspaces = options.workspaces;

  // Project ids already renamed by this plugin; a broken store reads as "none".
  function knownRenamed() {
    try {
      const ids = state.renamedProjectIds();
      return Array.isArray(ids) ? ids : [];
    } catch (e) {
      return [];
    }
  }

  function markRenamed(projectId) {
    try {
      state.markRenamed(projectId);
    } catch (e) {
      // Best effort: a lost mark only costs one redundant PATCH, which step 3 then skips.
    }
  }

  // The project that canonicalises to the root folder, if the server already has one.
  function findRootProject(projects, root) {
    for (const project of projects) {
      if (!project || typeof project !== "object") continue;
      const canonical = project.canonical;
      if (typeof canonical !== "string" || canonical.length === 0) continue;
      if (paths.samePath(canonical, root)) return project;
    }
    return null;
  }

  async function ensureNamed() {
    try {
      const ensured = await workspaces.ensureRoot();
      if (!ensured || ensured.ok !== true) {
        return {
          ok: false,
          code: (ensured && ensured.code) || "root.unavailable",
          detail: ensured && ensured.detail,
        };
      }
      const root = ensured.value.root;

      const listed = await sdk.listProjects();
      if (!listed || listed.ok !== true) {
        return {
          ok: false,
          code: (listed && listed.code) || "http.error",
          detail: listed && listed.detail,
        };
      }
      const projects = Array.isArray(listed.value) ? listed.value : [];

      const project = findRootProject(projects, root);
      if (!project) {
        // Normal before the first session exists: the server has no row for the root yet.
        return { ok: false, code: "root.unavailable", detail: "no project for root yet" };
      }

      const value = { projectId: project.id, canonical: project.canonical, renamed: false };
      if (project.name === GROUP_NAME) return { ok: true, value };

      const renamed = knownRenamed();
      if (renamed.indexOf(project.id) !== -1) return { ok: true, value };

      if (typeof project.id !== "string" || project.id.length === 0) {
        return { ok: false, code: "http.error", detail: "project row has no id" };
      }

      const patched = await sdk.patchProject(project.id, { name: GROUP_NAME });
      if (!patched || patched.ok !== true) {
        // No mark: a later attempt must be allowed to retry the rename.
        return {
          ok: false,
          code: (patched && patched.code) || "http.error",
          detail: patched && patched.detail,
        };
      }

      markRenamed(project.id);
      return { ok: true, value: { projectId: project.id, canonical: project.canonical, renamed: true } };
    } catch (e) {
      return { ok: false, code: "http.error", detail: e && String(e) };
    }
  }

  return { ensureNamed };
}

module.exports = { createGroup, GROUP_NAME };
