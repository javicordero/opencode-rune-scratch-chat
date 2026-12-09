"use strict";

// Pure rules for the sidebar block: where it sits, which sessions it lists, in which order, and
// how their titles read. No host APIs, so the whole module runs under Node in test/section.test.js.

const paths = require("./paths");

// A (the current choice): the block registers at `sidebar.section`, under the native actions.
// B: change this constant to "footer" and the one AddSlot in src/ui.js follows through slotAt();
// nothing else in the render changes. The host's contract (1.16) publishes no `sidebar.footer`
// slot yet, so B only becomes possible once the host offers one - the decision stays this line.
const PLACEMENT = "section";

// About 40% of an 820pt window, and room for six 28pt rows (176pt): five or six chats never
// scroll, and a long list scrolls inside the block instead of pushing the sections below it.
const LIST_MAX = 240;
// A guard for absurd titles (newlines, a whole prompt); the row's own `truncate` does the rest.
const TITLE_MAX = 120;

function slotAt(placement) {
  return "sidebar." + (placement === "footer" ? "footer" : "section");
}

function folderName(directory) {
  const parts = String(directory || "").split(/[\\/]+/).filter(function (part) {
    return part.length > 0;
  });
  return parts.length > 0 ? parts[parts.length - 1] : "";
}

// One line, no runs of spaces, and an ellipsis before `max`. The host truncates tabs by layout;
// this keeps a pasted prompt from arriving as a paragraph first.
function title(text, max) {
  const limit = typeof max === "number" && max > 0 ? Math.floor(max) : TITLE_MAX;
  let one = String(text === null || text === undefined ? "" : text)
    .replace(/\s+/g, " ")
    .trim();
  if (one.length > limit) {
    one = one.slice(0, Math.max(0, limit - 1)).replace(/[\s.,;:!?-]+$/, "") + "\u2026";
  }
  return one;
}

// The conversations of the root: sessions at the root or under it, never a subagent's own
// session (those share their parent's folder and belong to the conversation, not to the list).
// Newest activity first, then newest creation, then title, then id: a stable order every render.
function rows(sessions, root, maxChars) {
  const out = [];
  if (!Array.isArray(sessions) || typeof root !== "string" || root === "") return out;
  for (const session of sessions) {
    if (!session || typeof session !== "object") continue;
    const id = typeof session.id === "string" ? session.id : "";
    const directory = typeof session.directory === "string" ? session.directory : "";
    if (id === "" || directory === "") continue;
    if (session.parentId) continue;
    let inside = false;
    try {
      inside = paths.samePath(root, directory) || paths.isInsideRoot(root, directory);
    } catch (e) {
      inside = false;
    }
    if (!inside) continue;
    out.push({
      id: id,
      serverId: typeof session.serverId === "string" ? session.serverId : "",
      directory: directory,
      updated: typeof session.updated === "number" ? session.updated : -1,
      created: typeof session.created === "number" ? session.created : -1,
      name: typeof session.title === "string" ? session.title : "",
      title: title(session.title || folderName(directory), maxChars),
    });
  }
  out.sort(function (a, b) {
    if (a.updated !== b.updated) return b.updated - a.updated;
    if (a.created !== b.created) return b.created - a.created;
    const ta = a.name.toLowerCase();
    const tb = b.name.toLowerCase();
    if (ta !== tb) return ta < tb ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return out;
}

module.exports = {
  PLACEMENT: PLACEMENT,
  LIST_MAX: LIST_MAX,
  TITLE_MAX: TITLE_MAX,
  slotAt: slotAt,
  title: title,
  rows: rows,
};