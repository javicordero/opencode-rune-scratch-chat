// Convert to Project: copy a scratch chat into a folder of its own and move the session there.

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

function createConvert({ sdk, fs, state, Sessions }) {
  // Everything plan() checks, so run() can act without re-deciding anything but the race cases.
  async function plan(sessionId, input) {
    const spec = input || {};

    const session = Sessions.Get(sessionId);
    if (!session) return fail("session.notFound", sessionId);
    if (session.busy) return fail("session.busy", sessionId);

    const root = (state.settings() || {}).root;
    if (!root) return fail("root.unavailable");

    // Only a conversation folder can be converted; the root and anything outside it cannot.
    const from = session.directory;
    if (!paths.isInsideRoot(root, from)) {
      return fail("convert.sameFolder", from + " is not a scratch chat folder under " + root);
    }

    const name = paths.validateName(spec.name);
    if (!name.ok) return fail(name.code);

    const location = paths.validateDirectory(spec.location);
    if (!location.ok) return fail(location.code);

    if (!(await fs.exists(location.value))) return fail("path.notWritable", location.value);

    const to = paths.joinPath(location.value, name.value);
    // A copy into itself, into a parent or into a child would recurse or overwrite.
    if (paths.samePath(from, to) || paths.isInsideRoot(from, to)) {
      return fail("convert.sameFolder", to);
    }
    if (await fs.exists(to)) return fail("target.exists", to);

    return ok({ from, to, session });
  }

  // Never destructive: the source stays, and a copy made before a later failure stays too.
  async function run(planned) {
    if (!planned || !planned.from || !planned.to || !planned.session) {
      return fail("copy.failed", "invalid plan");
    }
    const { from, to, session } = planned;

    // plan() checked this; re-checking keeps a race from merging into an existing folder.
    if (await fs.exists(to)) return fail("target.exists", to);

    const copied = await fs.copyTree(from, to);
    if (!copied.ok) return fail("copy.failed", copied.detail || copied.code || to);

    if (!(await fs.isDirectory(to))) return fail("copy.partial", to);

    const git = await fs.gitInit(to);
    if (!git.ok) return fail("copy.partial", to);

    const moved = await sdk.moveSession(session.id, to);
    if (!moved.ok) return fail("move.failed", to);

    const after = await sdk.getSession(session.id);
    const directory = after.ok && after.value ? after.value.directory : null;
    if (!directory || !paths.samePath(directory, to)) return fail("move.failed", to);

    return ok({ directory: to });
  }

  return { plan, run };
}

// Which field the dialog flags for a Result code: the name field, the location field, or neither
// (an action failure such as a copy or a move must not paint either field red).
function errorField(code) {
  if (typeof code !== "string" || code === "") return null;
  if (code === "target.exists" || code.indexOf("name.") === 0) return "name";
  if (code.indexOf("path.") === 0) return "location";
  return null;
}

module.exports = { createConvert, errorField };
