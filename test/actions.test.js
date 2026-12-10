"use strict";

// Pure tests for the palette actions: which conversation Convert offers, and the folder name the
// convert dialog suggests. No host.

const assert = require("node:assert/strict");
const { test } = require("node:test");

const { canConvert, suggestedName } = require("../src/actions.js");

const ROOT = "C:\\Scratch Chat";

function session(overrides) {
  return Object.assign(
    { id: "s1", directory: ROOT, title: "Chat", busy: false },
    overrides || {}
  );
}

const AT_ROOT = session({ id: "s1", directory: ROOT });
const IN_FOLDER = session({ id: "s2", directory: ROOT + "\\2026-12-08-chat" });
const OUTSIDE = session({ id: "s3", directory: "C:\\Other\\chat" });

test("canConvert: the root conversation and any chat folder under the root, not busy", function () {
  assert.strictEqual(canConvert(AT_ROOT, ROOT), true);
  assert.strictEqual(canConvert(IN_FOLDER, ROOT), true);
  assert.strictEqual(canConvert(OUTSIDE, ROOT), false);
  assert.strictEqual(canConvert(session({ directory: IN_FOLDER.directory, busy: true }), ROOT), false);
  assert.strictEqual(canConvert(session({ directory: ROOT, busy: true }), ROOT), false);
  assert.strictEqual(canConvert(null, ROOT), false);
  assert.strictEqual(canConvert(AT_ROOT, ""), false);
});

test("suggestedName: the title as a slug, else the folder's own leaf", function () {
  assert.strictEqual(suggestedName(session({ title: "Chat E" }), ROOT + "\\2026-12-08-chat"), "chat-e");
  assert.strictEqual(suggestedName(session({ title: "  Fix the parser  " }), ROOT + "\\x"), "fix-the-parser");
  assert.strictEqual(suggestedName(session({ title: "" }), ROOT + "\\2026-12-08-chat"), "2026-12-08-chat");
  assert.strictEqual(suggestedName(null, ROOT + "\\leaf"), "leaf");
  assert.strictEqual(suggestedName(session({ title: "" }), ""), "");
});
