"use strict";

// Pure unit tests for src/section.js: placement, root filtering, activity order and titles.
// No host and no disk.

const assert = require("assert");
const section = require("../src/section.js");

let passes = 0;
let failures = 0;

function check(label, fn) {
  try {
    fn();
    passes += 1;
    console.log("ok - " + label);
  } catch (err) {
    failures += 1;
    console.log("not ok - " + label);
    const lines = String((err && err.stack) || err).split("\n");
    console.log("  " + lines.slice(0, 3).join("\n  "));
  }
}

const ROOT = "C:\\Chats\\Scratch";

function session(id, directory, title, updated, extra) {
  return Object.assign(
    { id: id, directory: directory, title: title, updated: updated, created: 1 },
    extra || {}
  );
}

// --- placement ---------------------------------------------------------------

check("placement: section is the single choice today", function () {
  assert.strictEqual(section.PLACEMENT, "section");
});

check("placement: slotAt maps both placements", function () {
  assert.strictEqual(section.slotAt(section.PLACEMENT), "sidebar.section");
  assert.strictEqual(section.slotAt("footer"), "sidebar.footer");
  assert.strictEqual(section.slotAt("anything"), "sidebar.section");
});

// --- filtering ---------------------------------------------------------------

check("rows: keeps the root and folders under it only", function () {
  const rows = section.rows(
    [
      session("a", ROOT, "At the root", 1),
      session("b", ROOT + "\\2026-01-01-one", "Inside", 2),
      session("c", "C:\\Chats\\Other\\x", "Outside", 3),
      session("d", "C:\\Chats\\Scratchy", "Sibling prefix", 4),
    ],
    ROOT
  );
  assert.deepStrictEqual(rows.map(function (r) { return r.id; }), ["b", "a"]);
});

check("rows: drops subagents, empty fields and junk", function () {
  const rows = section.rows(
    [
      session("child", ROOT + "\\p", "Subagent", 9, { parentId: "parent" }),
      session("", ROOT, "No id", 8),
      session("no-dir", "", "No directory", 7),
      null,
      "not a session",
      session("ok", ROOT + "\\p", "Kept", 1),
    ],
    ROOT
  );
  assert.deepStrictEqual(rows.map(function (r) { return r.id; }), ["ok"]);
});

check("rows: no root or no list means no rows", function () {
  assert.deepStrictEqual(section.rows([session("a", ROOT, "x", 1)], ""), []);
  assert.deepStrictEqual(section.rows(null, ROOT), []);
  assert.deepStrictEqual(section.rows([session("a", ROOT, "x", 1)], null), []);
});

// --- order -------------------------------------------------------------------

check("rows: newest activity first, not folder name", function () {
  const rows = section.rows(
    [
      session("old", ROOT + "\\a-old", "Old", 100),
      session("new", ROOT + "\\z-new", "New", 300),
      session("mid", ROOT + "\\m-mid", "Mid", 200),
    ],
    ROOT
  );
  assert.deepStrictEqual(rows.map(function (r) { return r.id; }), ["new", "mid", "old"]);
});

check("rows: ties fall to creation, then title, then id", function () {
  const rows = section.rows(
    [
      session("c", ROOT + "\\c", "Same", 5, { created: 1 }),
      session("b", ROOT + "\\b", "Same", 5, { created: 2 }),
      session("a", ROOT + "\\a", "Same", 5, { created: 2 }),
    ],
    ROOT
  );
  assert.deepStrictEqual(rows.map(function (r) { return r.id; }), ["a", "b", "c"]);
});

check("rows: a missing updated time sorts last, without throwing", function () {
  const rows = section.rows(
    [session("none", ROOT + "\\n", "No time"), session("one", ROOT + "\\o", "Time", 10)],
    ROOT
  );
  assert.deepStrictEqual(rows.map(function (r) { return r.id; }), ["one", "none"]);
});

// --- titles ------------------------------------------------------------------

check("title: collapses whitespace and trims", function () {
  assert.strictEqual(section.title("  Fix\n\nthe\tbug  "), "Fix the bug");
});

check("title: truncates at the limit with an ellipsis", function () {
  const out = section.title("abcdefghij", 6);
  assert.strictEqual(out, "abcde\u2026");
  assert.strictEqual(out.length, 6);
  assert.strictEqual(section.title("short", 6), "short");
});

check("title: empty sessions fall back to their folder name", function () {
  const rows = section.rows([session("a", ROOT + "\\2026-01-02-alpha", "")], ROOT);
  assert.strictEqual(rows[0].title, "2026-01-02-alpha");
});

check("rows: keeps the input objects untouched and exposes what the row needs", function () {
  const input = session("a", ROOT + "\\p", "Keep me", 42, { serverId: "local" });
  const before = JSON.stringify(input);
  const rows = section.rows([input], ROOT);
  assert.strictEqual(JSON.stringify(input), before);
  assert.strictEqual(rows[0].id, "a");
  assert.strictEqual(rows[0].serverId, "local");
  assert.strictEqual(rows[0].title, "Keep me");
  assert.strictEqual(rows[0].updated, 42);
});

console.log("PASSES=" + passes + " FAILURES=" + failures);
process.exitCode = failures === 0 ? 0 : 1;