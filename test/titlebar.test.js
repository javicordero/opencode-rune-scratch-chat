"use strict";

// Pure unit tests for src/titlebar.js: the pills are hidden only by an explicit `false`.
// No host and no disk.

const assert = require("node:assert/strict");
const { test } = require("node:test");

const { titlebarVisible } = require("../src/titlebar.js");

test("titlebarVisible: shown by default", function () {
  assert.strictEqual(titlebarVisible({}), true);
  assert.strictEqual(titlebarVisible({ showTitlebarActions: true }), true);
  assert.strictEqual(titlebarVisible({ showTitlebarActions: undefined }), true);
});

test("titlebarVisible: only an explicit false hides the pills", function () {
  assert.strictEqual(titlebarVisible({ showTitlebarActions: false }), false);
  assert.strictEqual(
    titlebarVisible({ root: "C:\\Chats", initGit: true, showTitlebarActions: false }),
    false
  );
});

test("titlebarVisible: fail-open on missing or malformed settings", function () {
  assert.strictEqual(titlebarVisible(undefined), true);
  assert.strictEqual(titlebarVisible(null), true);
  assert.strictEqual(titlebarVisible(), true);
  assert.strictEqual(titlebarVisible("settings"), true);
  assert.strictEqual(titlebarVisible(42), true);
  assert.strictEqual(titlebarVisible([]), true);
  assert.strictEqual(titlebarVisible([false]), true);
  assert.strictEqual(titlebarVisible(function () {}), true);
  assert.strictEqual(titlebarVisible({ showTitlebarActions: "false" }), true);
  assert.strictEqual(titlebarVisible({ showTitlebarActions: 0 }), true);
  assert.strictEqual(titlebarVisible({ showTitlebarActions: null }), true);
});
