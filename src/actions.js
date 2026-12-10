"use strict";

// Which conversation actions the palette offers right now: a pure predicate over the routed
// session and the root. The UI supplies the services; this stays host-free.

const paths = require("./paths");

function rootText(root) {
  return typeof root === "string" && root !== "" ? root : "";
}

function directoryOf(session) {
  if (!session || typeof session !== "object") return null;
  const directory = session.directory;
  if (typeof directory !== "string" || directory === "") return null;
  return directory;
}

// Convert gathers a conversation into a project of its own: the root conversation is moved out
// (there is nothing to copy it over), and a chat folder inside the root is copied so it keeps its
// scratch history. Both are the same user-facing action and share one dialog.
function canConvert(session, root) {
  if (!session || typeof session !== "object" || session.busy === true) return false;
  const directory = directoryOf(session);
  if (!directory) return false;
  const base = rootText(root);
  if (base === "") return false;
  return paths.samePath(base, directory) || paths.isInsideRoot(base, directory);
}

// What the convert dialog suggests as the new folder's name: the conversation's title as a slug,
// and the current folder's own leaf when there is no title to read.
function suggestedName(session, directory) {
  const title = session && typeof session.title === "string" ? session.title.trim() : "";
  if (title !== "") return paths.slugify(title);
  const parts = String(directory || "").split(/[\\/]+/).filter(function (part) {
    return part.length > 0;
  });
  return parts.length > 0 ? parts[parts.length - 1] : "";
}

module.exports = {
  canConvert: canConvert,
  suggestedName: suggestedName,
};
