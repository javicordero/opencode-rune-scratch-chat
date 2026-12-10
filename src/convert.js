// Convert to Project: promote a scratch conversation into a project folder of its own. A chat
// folder inside the root is copied and the session moved there; a conversation sitting at the
// root itself is moved straight into the new folder (the case Adopt used to own).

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

// A Result from a helper, kept as-is when it carries a detail.
function carry(result) {
  return result.detail === undefined ? fail(result.code) : fail(result.code, result.detail);
}

// Whether a destination collides with the scratch root in either direction: the root itself, a
// folder under it, or an ancestor that would wrap it. All three would keep the conversation in
// (or put it above) the root's project, so they are rejected before anything is copied or moved.
function overlapsRoot(root, target) {
  return (
    paths.samePath(root, target) ||
    paths.isInsideRoot(root, target) ||
    paths.isInsideRoot(target, root)
  );
}

// What is already at the destination: missing is free, an existing empty folder is reused,
// anything else is refused (nothing is ever overwritten or merged over user files).
async function inspectDestination(fs, target) {
  if (!(await fs.exists(target))) return ok({ exists: false });
  if (!(await fs.isDirectory(target))) return fail("path.notDirectory", target);
  if (!(await fs.isEmpty(target))) return fail("target.exists", target);
  return ok({ exists: true });
}

// The closest ancestor of "directory" (itself included) holding a ".git" entry, or null. A
// worktree's ".git" is a file, so existence is enough; the walk stops at the drive/share root.
async function findWorkTree(fs, directory) {
  let current = directory;
  while (current !== "") {
    if (await fs.exists(paths.joinPath(current, ".git"))) return current;
    current = paths.parentPath(current);
  }
  return null;
}

// Gives "directory" a repository unless it already belongs to one: no nested "git init" when an
// ancestor owns a work tree, a fresh repository otherwise. A thrown git call becomes git.failed.
async function ensureRepository(fs, directory) {
  if ((await findWorkTree(fs, directory)) !== null) return ok("already");
  try {
    const git = await fs.gitInit(directory);
    if (git && git.ok) return ok("initialized");
    return fail("git.failed", (git && git.detail) || directory);
  } catch (cause) {
    return fail("git.failed", cause instanceof Error ? cause.message : String(cause));
  }
}

// Best effort: a rollback that fails must not replace the failure the caller already has.
async function rollback(fs, directory) {
  try {
    await fs.removeTree(directory);
  } catch (cause) {
    // The folder stays; the original failure is what the caller sees.
  }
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

    // The origin decides the variant: a conversation at the root itself is moved (the old Adopt
    // case), one strictly inside the root is copied so it keeps its scratch history.
    const from = session.directory;
    let variant;
    if (paths.samePath(root, from)) {
      variant = "move";
    } else if (paths.isInsideRoot(root, from)) {
      variant = "copy";
    } else {
      return fail("convert.sameFolder", from + " is not a scratch chat folder under " + root);
    }

    const name = paths.validateName(spec.name);
    if (!name.ok) return fail(name.code);

    const location = paths.validateDirectory(spec.location);
    if (!location.ok) return fail(location.code);

    if (!(await fs.exists(location.value))) return fail("path.missing", location.value);
    if (!(await fs.isDirectory(location.value))) return fail("path.notDirectory", location.value);

    const to = paths.joinPath(location.value, name.value);
    // The destination must become a project of its own. The root is already one project (its own
    // .git), so a folder at, under or above it would resolve back to (or wrap) the same project.
    if (overlapsRoot(root, to)) return fail("convert.sameFolder", to);
    // A copy into itself, into a parent or into a child would recurse or overwrite. The move
    // starts at the root, which overlapsRoot already covers in every direction.
    if (
      variant === "copy" &&
      (paths.samePath(from, to) || paths.isInsideRoot(from, to) || paths.isInsideRoot(to, from))
    ) {
      return fail("convert.sameFolder", to);
    }

    // Missing is free; an existing empty folder is reused; anything else is refused before the
    // copy or the move. run() re-inspects the same way to close the race.
    const destination = await inspectDestination(fs, to);
    if (!destination.ok) return carry(destination);

    return ok({ from, to, session, reused: destination.value.exists, variant });
  }

  // Copy variant: never destructive, the source stays. A copy made before a failure is rolled
  // back only while the session has not been asked to move; after a move the folder is never
  // removed.
  async function runCopy(planned) {
    const { from, to, session } = planned;

    // plan() checked this; re-checking keeps a race from merging into a folder that filled up.
    const destination = await inspectDestination(fs, to);
    if (!destination.ok) return carry(destination);
    const reused = destination.value.exists;

    const copied = await fs.copyTree(from, to);
    if (!copied.ok) return fail("copy.failed", copied.detail || copied.code || to);

    if (!(await fs.isDirectory(to))) {
      // Before the move: dropping the partial copy keeps the next attempt clean. A folder that
      // was already there is never removed, even when the copy into it failed.
      if (!reused) await fs.removeTree(to);
      return fail("copy.partial", to);
    }

    const repository = await ensureRepository(fs, to);
    if (!repository.ok) {
      // Before the move: a copy this call made is dropped so the next attempt is clean. A folder
      // that was already there is never removed.
      if (!reused) await fs.removeTree(to);
      return carry(repository);
    }

    const moved = await sdk.moveSession(session.id, to);
    if (!moved.ok) return fail("move.failed", to);

    // Trust the server's answer, never the request we sent.
    const after = await sdk.getSession(session.id);
    const directory = after.ok && after.value ? after.value.directory : null;
    if (!directory || !paths.samePath(directory, to)) return fail("move.failed", to);

    return ok({ variant: "copy", directory: to });
  }

  // Move variant (the old Adopt): no copy. The final folder is <location>\\<name>; a missing one
  // is created, an existing empty one is reused untouched, and the session is moved into it.
  async function runMove(planned) {
    const { to, session } = planned;

    // plan() checked this; re-checking keeps a race from merging into a folder that filled up.
    const destination = await inspectDestination(fs, to);
    if (!destination.ok) return carry(destination);
    const reused = destination.value.exists;

    // Whether this call made the folder: only then may a failed step before the move remove it.
    let created = false;
    if (!reused) {
      const made = await fs.mkdirs(to);
      if (!made.ok) return fail(made.code || "path.notWritable", made.detail || to);
      created = true;
    }

    const repository = await ensureRepository(fs, to);
    if (!repository.ok) {
      // Before the move: only a folder this call made is dropped; a reused one is never removed.
      if (created) await rollback(fs, to);
      return carry(repository);
    }

    // The move is the last moment a rollback is safe: the session may already point at the folder
    // even when the answer is lost, so nothing is removed after this point. A missing or busy
    // session keeps its own code, as the old Adopt did; anything else is move.failed.
    const moved = await sdk.moveSession(session.id, to);
    if (!moved.ok) {
      const code =
        moved.code === "session.notFound" || moved.code === "session.busy"
          ? moved.code
          : "move.failed";
      return fail(code, moved.detail || to);
    }

    // Trust the server's answer, never the request we sent. The folder stays: the session may be in it.
    const after = await sdk.getSession(session.id);
    const directory = after.ok && after.value ? after.value.directory : null;
    if (!directory || !paths.samePath(directory, to)) return fail("move.failed", to);

    return ok({ variant: "move", directory: to });
  }

  async function run(planned) {
    if (!planned || !planned.from || !planned.to || !planned.session) {
      return fail("copy.failed", "invalid plan");
    }
    return planned.variant === "move" ? runMove(planned) : runCopy(planned);
  }

  return { plan, run };
}

// Which field the dialog flags for a Result code: the name field, the location field, or neither
// (an action failure such as a copy or a move must not paint either field red).
function errorField(code) {
  if (typeof code !== "string" || code === "") return null;
  if (code === "target.exists" || code.indexOf("name.") === 0) return "name";
  if (code === "convert.sameFolder" || code.indexOf("path.") === 0) return "location";
  return null;
}

module.exports = { createConvert, errorField };
