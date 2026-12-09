"use strict";

// Pure unit tests for src/section.js: the single placement decision. No host and no disk.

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

check("placement: section is the single choice today", function () {
  assert.strictEqual(section.PLACEMENT, "section");
});

check("placement: slotAt maps both placements", function () {
  assert.strictEqual(section.slotAt(section.PLACEMENT), "sidebar.section");
  assert.strictEqual(section.slotAt("footer"), "sidebar.footer");
  assert.strictEqual(section.slotAt("anything"), "sidebar.section");
});

console.log("PASSES=" + passes + " FAILURES=" + failures);
process.exitCode = failures === 0 ? 0 : 1;