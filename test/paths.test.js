"use strict";

// Pure unit tests for src/paths.js: no framework, no host.

const assert = require("assert");
const paths = require("../src/paths.js");

const WIN = process.platform === "win32";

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

function expectCode(result, expected) {
  assert.ok(result, "no Result returned");
  assert.strictEqual(result.ok, false, "expected a failure, got " + JSON.stringify(result));
  assert.strictEqual(result.code, expected, "expected code " + expected);
}

function expectOk(result) {
  assert.ok(result && result.ok === true, "expected ok, got " + JSON.stringify(result));
}

// --- slugify ---------------------------------------------------------------

check("slugify: spaces become single dashes", function () {
  assert.strictEqual(paths.slugify("My Chat"), "my-chat");
  assert.strictEqual(paths.slugify("a___b"), "a-b");
  assert.strictEqual(paths.slugify("---x---"), "x");
});

check("slugify: strips diacritics", function () {
  assert.strictEqual(paths.slugify("Café con leche"), "cafe-con-leche");
  assert.strictEqual(paths.slugify("ÁÉÍÓÚ Über"), "aeiou-uber");
  assert.strictEqual(paths.slugify("naïve façade"), "naive-facade");
});

check("slugify: drops symbols and punctuation", function () {
  assert.strictEqual(paths.slugify("  Hello, World!!  "), "hello-world");
  assert.strictEqual(paths.slugify("a+b=c?d"), "a-b-c-d");
  assert.strictEqual(paths.slugify("ABC"), "abc");
});

check("slugify: empty input falls back to chat", function () {
  assert.strictEqual(paths.slugify(""), "chat");
  assert.strictEqual(paths.slugify("!!!"), "chat");
  assert.strictEqual(paths.slugify(null), "chat");
  assert.strictEqual(paths.slugify(undefined), "chat");
  assert.strictEqual(paths.slugify("日本"), "chat");
});

check("slugify: caps at 40 chars without a trailing dash", function () {
  const long = "a".repeat(100);
  assert.strictEqual(paths.slugify(long), "a".repeat(40));
  assert.strictEqual(paths.slugify(long).length, 40);

  const cut = paths.slugify("word ".repeat(20));
  assert.ok(cut.length <= 40, "length " + cut.length);
  assert.ok(!/-$/.test(cut), "trailing dash: " + cut);
  assert.ok(!/^-/.test(cut), "leading dash: " + cut);
});

// --- workspaceName ---------------------------------------------------------

check("workspaceName: date, dash, slug", function () {
  const ms = new Date(2026, 11, 8, 15, 30, 0).getTime();
  assert.strictEqual(paths.workspaceName(ms, "My Chat", []), "2026-12-08-my-chat");
});

check("workspaceName: empty title becomes chat", function () {
  const ms = new Date(2026, 11, 9, 1, 0, 0).getTime();
  assert.strictEqual(paths.workspaceName(ms, "", []), "2026-12-09-chat");
  assert.strictEqual(paths.workspaceName(ms, "   ", []), "2026-12-09-chat");
});

check("workspaceName: suffixes on collision, case-insensitive", function () {
  const ms = new Date(2026, 11, 8, 12, 0, 0).getTime();
  assert.strictEqual(paths.workspaceName(ms, "My Chat", ["2026-12-08-my-chat"]), "2026-12-08-my-chat-2");
  assert.strictEqual(paths.workspaceName(ms, "My Chat", ["2026-12-08-MY-CHAT"]), "2026-12-08-my-chat-2");
  assert.strictEqual(
    paths.workspaceName(ms, "My Chat", ["2026-12-08-my-chat", "2026-12-08-my-chat-2"]),
    "2026-12-08-my-chat-3"
  );
  assert.strictEqual(paths.workspaceName(ms, "My Chat", null), "2026-12-08-my-chat");
});

check("workspaceName: understands folders given as full paths", function () {
  const ms = new Date(2026, 11, 8, 7, 0, 0).getTime();
  assert.strictEqual(
    paths.workspaceName(ms, "my chat", ["C:\\Users\\me\\Scratch Chat\\2026-12-08-my-chat"]),
    "2026-12-08-my-chat-2"
  );
});

check("workspaceName: uses the local day at every hour", function () {
  for (let hour = 0; hour < 24; hour += 1) {
    const date = new Date(2026, 2, 5, hour, 30, 0);
    assert.strictEqual(paths.workspaceName(date.getTime(), "chat", []), "2026-03-05-chat", "hour " + hour);
  }
});

check("workspaceName: zero-pads months and days", function () {
  assert.strictEqual(paths.workspaceName(new Date(2026, 0, 31).getTime(), "", []), "2026-01-31-chat");
});

check("workspaceName: bad input still yields a dated name", function () {
  assert.ok(/^\d{4}-\d{2}-\d{2}-chat$/.test(paths.workspaceName(NaN, null, [])), "NaN date");
  assert.ok(/^\d{4}-\d{2}-\d{2}-chat$/.test(paths.workspaceName(undefined, null, [])), "missing date");
});

// --- isInsideRoot ----------------------------------------------------------

check("isInsideRoot: root itself is not inside", function () {
  assert.strictEqual(paths.isInsideRoot("C:\\Root", "C:\\Root"), false);
  assert.strictEqual(paths.isInsideRoot("C:\\Root", "C:\\Root\\"), false);
});

check("isInsideRoot: strict descendant", function () {
  assert.strictEqual(paths.isInsideRoot("C:\\Root", "C:\\Root\\a"), true);
  assert.strictEqual(paths.isInsideRoot("C:\\Root", "C:\\Root\\a\\b\\c"), true);
});

check("isInsideRoot: rejects a false prefix", function () {
  assert.strictEqual(paths.isInsideRoot("C:\\Root", "C:\\Root2"), false);
  assert.strictEqual(paths.isInsideRoot("C:\\Root", "C:\\Root2\\a"), false);
  assert.strictEqual(paths.isInsideRoot("C:\\Root", "C:\\Other\\Root"), false);
});

check("isInsideRoot: resolves .. so it cannot escape", function () {
  assert.strictEqual(paths.isInsideRoot("C:\\Root", "C:\\Root\\..\\Other"), false);
  assert.strictEqual(paths.isInsideRoot("C:\\Root", "C:\\Root\\..\\Root2\\a"), false);
  assert.strictEqual(paths.isInsideRoot("C:\\Root", "C:\\Root\\a\\..\\b"), true);
});

check("isInsideRoot: accepts either separator", function () {
  assert.strictEqual(paths.isInsideRoot("C:\\Root", "C:/Root/a"), true);
  assert.strictEqual(paths.isInsideRoot("C:/Root", "C:\\Root\\a"), true);
  assert.strictEqual(paths.isInsideRoot("C:\\Root\\", "C:\\Root\\a\\"), true);
});

check("isInsideRoot: case-insensitive on win32", function () {
  if (!WIN) return;
  assert.strictEqual(paths.isInsideRoot("C:\\Root", "c:\\root\\sub"), true);
});

check("isInsideRoot: drive root and UNC share", function () {
  assert.strictEqual(paths.isInsideRoot("C:\\", "C:\\a"), true);
  assert.strictEqual(paths.isInsideRoot("C:\\", "C:\\"), false);
  assert.strictEqual(paths.isInsideRoot("\\\\server\\share", "\\\\server\\share\\dir"), true);
  assert.strictEqual(paths.isInsideRoot("\\\\server\\share", "\\\\server\\share2\\dir"), false);
});

check("isInsideRoot: other drives and bad input are outside", function () {
  assert.strictEqual(paths.isInsideRoot("C:\\Root", "D:\\Root\\a"), false);
  assert.strictEqual(paths.isInsideRoot("", "C:\\Root\\a"), false);
  assert.strictEqual(paths.isInsideRoot(null, "C:\\Root\\a"), false);
  assert.strictEqual(paths.isInsideRoot("C:\\Root", ""), false);
  assert.strictEqual(paths.isInsideRoot("C:\\Root", "Root\\a"), false);
});

// --- samePath --------------------------------------------------------------

check("samePath: separator, case and trailing slash insensitive", function () {
  assert.strictEqual(paths.samePath("C:\\Root\\", "C:\\Root"), true);
  assert.strictEqual(paths.samePath("C:\\Root\\a", "C:/Root/a"), true);
  if (WIN) assert.strictEqual(paths.samePath("C:\\Root\\A", "c:\\root\\a"), true);
});

check("samePath: different paths and empty input", function () {
  assert.strictEqual(paths.samePath("C:\\Root\\a", "C:\\Root\\b"), false);
  assert.strictEqual(paths.samePath("C:\\Root", "C:\\Root2"), false);
  assert.strictEqual(paths.samePath("", ""), false);
  assert.strictEqual(paths.samePath(null, "C:\\Root"), false);
});

// --- joinPath --------------------------------------------------------------

check("joinPath: joins with the platform separator", function () {
  assert.strictEqual(paths.joinPath("C:\\Root", "chat"), "C:\\Root" + (WIN ? "\\" : "/") + "chat");
  assert.strictEqual(paths.joinPath("C:\\Root\\", "chat"), "C:\\Root" + (WIN ? "\\" : "/") + "chat");
  assert.strictEqual(paths.joinPath("", "chat"), "chat");
  assert.strictEqual(paths.joinPath("C:\\Root", "\\chat"), "C:\\Root" + (WIN ? "\\" : "/") + "chat");
});

// --- validateName ----------------------------------------------------------

check("validateName: valid names keep their spaces", function () {
  const one = paths.validateName("My Project 1");
  expectOk(one);
  assert.strictEqual(one.value, "My Project 1");
  expectOk(paths.validateName("a".repeat(64)));
  expectOk(paths.validateName("COM10"));
  expectOk(paths.validateName("CONSOLE"));
  expectOk(paths.validateName("my.con"));
});

check("validateName: empty and whitespace are name.empty", function () {
  expectCode(paths.validateName(""), "name.empty");
  expectCode(paths.validateName("   "), "name.empty");
  expectCode(paths.validateName(null), "name.empty");
  expectCode(paths.validateName(42), "name.empty");
});

check("validateName: over 64 chars is name.tooLong", function () {
  expectCode(paths.validateName("a".repeat(65)), "name.tooLong");
});

check("validateName: every forbidden character is name.illegalChars", function () {
  const bad = ["<", ">", ":", '"', "/", "\\", "|", "?", "*", "%", "\u0001", "\n"];
  for (let i = 0; i < bad.length; i += 1) {
    expectCode(paths.validateName("a" + bad[i] + "b"), "name.illegalChars");
  }
});

check("validateName: trailing space or dot is name.trailingDotSpace", function () {
  expectCode(paths.validateName("name."), "name.trailingDotSpace");
  expectCode(paths.validateName("name "), "name.trailingDotSpace");
  expectCode(paths.validateName("."), "name.trailingDotSpace");
});

check("validateName: reserved device names with or without extension", function () {
  expectCode(paths.validateName("CON"), "name.reservedWord");
  expectCode(paths.validateName("con"), "name.reservedWord");
  expectCode(paths.validateName("Aux"), "name.reservedWord");
  expectCode(paths.validateName("NUL.txt"), "name.reservedWord");
  expectCode(paths.validateName("COM1.log"), "name.reservedWord");
  expectCode(paths.validateName("LPT9.tar.gz"), "name.reservedWord");
  expectCode(paths.validateName("PRN"), "name.reservedWord");
});

check("RESERVED_WORDS: 4 devices plus COM1-9 and LPT1-9", function () {
  assert.strictEqual(paths.RESERVED_WORDS.length, 22);
  ["CON", "PRN", "AUX", "NUL", "COM1", "COM9", "LPT1", "LPT9"].forEach(function (word) {
    assert.ok(paths.RESERVED_WORDS.indexOf(word) !== -1, word);
  });
});

// --- validateDirectory -----------------------------------------------------

check("validateDirectory: absolute drive and UNC paths pass", function () {
  const drive = paths.validateDirectory("C:\\Users\\me\\Scratch Chat");
  expectOk(drive);
  assert.strictEqual(drive.value, "C:\\Users\\me\\Scratch Chat");
  expectOk(paths.validateDirectory("C:/Users/me/Scratch Chat"));
  expectOk(paths.validateDirectory("\\\\server\\share\\dir"));
});

check("validateDirectory: relative and drive-only paths fail", function () {
  expectCode(paths.validateDirectory("relative\\path"), "path.notAbsolute");
  expectCode(paths.validateDirectory("C:"), "path.notAbsolute");
  expectCode(paths.validateDirectory("C:relative"), "path.notAbsolute");
  expectCode(paths.validateDirectory("/unix/path"), "path.notAbsolute");
  expectCode(paths.validateDirectory("\\\\server"), "path.notAbsolute");
});

check("validateDirectory: wildcards and empty input fail", function () {
  expectCode(paths.validateDirectory("C:\\bad*path"), "path.notAbsolute");
  expectCode(paths.validateDirectory("C:\\bad?path"), "path.notAbsolute");
  expectCode(paths.validateDirectory(""), "path.notAbsolute");
  expectCode(paths.validateDirectory("   "), "path.notAbsolute");
  expectCode(paths.validateDirectory(null), "path.notAbsolute");
});

console.log("PASSES=" + passes + " FAILURES=" + failures);
process.exitCode = failures ? 1 : 0;