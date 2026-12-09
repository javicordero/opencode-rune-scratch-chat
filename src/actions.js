"use strict";

// Which conversation actions the palette offers right now: pure predicates over the routed
// session, the root and the user's switch. The UI supplies the services; this stays host-free.

const paths = require("./paths");

function rootText(root) {
  return typeof root === "string" && root !== "" ? root : "";
}

// Adopt moves a conversation that lives at the root itself into a fresh subfolder of it.
function canAdopt(session, root, showActions) {
  if (showActions === false) return false;
  if (!session || typeof session !== "object" || session.busy === true) return false;
  if (typeof session.directory !== "string" || session.directory === "") return false;
  const base = rootText(root);
  return base !== "" && paths.samePath(base, session.directory);
}

// Delete removes a conversation folder inside the root; the root itself is never a candidate.
function canDelete(session, root, showActions) {
  if (showActions === false) return false;
  if (!session || typeof session !== "object") return false;
  if (typeof session.directory !== "string" || session.directory === "") return false;
  const base = rootText(root);
  return base !== "" && paths.isInsideRoot(base, session.directory);
}

module.exports = { canAdopt: canAdopt, canDelete: canDelete };
