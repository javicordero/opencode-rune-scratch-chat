"use strict";

// Pure unit tests for src/paths.js: no framework, no host.

const assert = require("assert");
const paths = require("../src/paths.js");

const WIN = process.platform === "win32";
const SEP = WIN ? "\\" : "/";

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

function pad(value, width) {
  let text = String(value);
  while (text.length < width) text = "0" + text;
  return text;
}

function localDay(date) {
  return pad(date.getFullYear(), 4) + "-" + pad(date.getMonth() + 1, 2) + "-" + pad(date.getDate(), 2);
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
  assert.strictEqual(paths.isInsideRoot("c:\\ROOT", "C:\\Root\\Sub"), true);
  assert.strictEqual(paths.isInsideRoot("C:\\Root", "c:\\root2\\sub"), false);
});

check("isInsideRoot: drive root and UNC share", function () {
  assert.strictEqual(paths.isInsideRoot("C:\\", "C:\\a"), true);
  assert.strictEqual(paths.isInsideRoot("C:\\", "C:\\"), false);
  assert.strictEqual(paths.isInsideRoot("\\\\server\\share", "\\\\server\\share\\dir"), true);
  assert.strictEqual(paths.isInsideRoot("\\\\server\\share", "\\\\server\\share2\\dir"), false);
});

check("isInsideRoot: UNC share cannot be escaped with ..", function () {
  // ".." clamps at the UNC server/share pair, as it does at a drive root: it drops instead of climbing.
  assert.strictEqual(paths.isInsideRoot("\\\\server\\share", "\\\\server\\share\\..\\other"), true);
  assert.strictEqual(paths.isInsideRoot("\\\\server\\share\\dir", "\\\\server\\share\\dir\\sub"), true);
  assert.strictEqual(paths.isInsideRoot("\\\\server\\share", "\\\\SERVER\\SHARE\\dir"), WIN);
  assert.strictEqual(paths.isInsideRoot("\\\\server\\share", "C:\\share\\dir"), false);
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

check("samePath: UNC paths compare by segments", function () {
  assert.strictEqual(paths.samePath("\\\\server\\share", "//server/share"), true);
  assert.strictEqual(paths.samePath("\\\\server\\share\\", "\\\\server\\share"), true);
  assert.strictEqual(paths.samePath("\\\\server\\share", "\\\\server\\other"), false);
});

// --- parentPath ------------------------------------------------------------

check("parentPath: the containing folder, keeping the separators written", function () {
  assert.strictEqual(paths.parentPath("C:\\Users\\me\\Downloads"), "C:\\Users\\me");
  assert.strictEqual(paths.parentPath("C:\\Users\\me\\Downloads\\"), "C:\\Users\\me");
  assert.strictEqual(paths.parentPath("C:/Users/me/Downloads"), "C:/Users/me");
  assert.strictEqual(paths.parentPath("C:\\Users"), "C:\\");
});

check("parentPath: a root has no parent", function () {
  assert.strictEqual(paths.parentPath("C:\\"), "");
  assert.strictEqual(paths.parentPath("C:"), "");
  assert.strictEqual(paths.parentPath("\\\\server\\share"), "");
  assert.strictEqual(paths.parentPath("\\\\server\\share\\team"), "\\\\server\\share");
  assert.strictEqual(paths.parentPath(""), "");
  assert.strictEqual(paths.parentPath(null), "");
});

check("parentPath: trims the whole text first, so a trailing space vanishes", function () {
  assert.strictEqual(paths.parentPath("C:\\Users\\me "), "C:\\Users");
  assert.strictEqual(paths.parentPath("C:\\Users\\me\\ "), "C:\\Users");
  assert.strictEqual(paths.parentPath("   "), "");
});

// --- joinPath --------------------------------------------------------------

check("joinPath: joins with the platform separator", function () {
  assert.strictEqual(paths.joinPath("C:\\Root", "chat"), "C:\\Root" + (WIN ? "\\" : "/") + "chat");
  assert.strictEqual(paths.joinPath("C:\\Root\\", "chat"), "C:\\Root" + (WIN ? "\\" : "/") + "chat");
  assert.strictEqual(paths.joinPath("", "chat"), "chat");
  assert.strictEqual(paths.joinPath("C:\\Root", "\\chat"), "C:\\Root" + (WIN ? "\\" : "/") + "chat");
});

check("joinPath: UNC base keeps its share", function () {
  assert.strictEqual(paths.joinPath("\\\\server\\share", "chat"), "\\\\server\\share" + SEP + "chat");
  assert.strictEqual(paths.joinPath("C:\\Root", ""), "C:\\Root");
  assert.strictEqual(paths.joinPath(null, "chat"), "chat");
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
  expectCode(paths.validateName("CON.txt"), "name.reservedWord");
  expectCode(paths.validateName("con."), "name.trailingDotSpace");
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

// --- edge: trailing spaces -------------------------------------------------

check("edge: trailing spaces stay inside the segment", function () {
  assert.strictEqual(paths.samePath("C:\\Root ", "C:\\Root"), false);
  assert.strictEqual(paths.samePath("C:\\Root", "C:\\Root "), false);
  assert.strictEqual(paths.isInsideRoot("C:\\Root", "C:\\Root \\a"), false);
  assert.strictEqual(paths.isInsideRoot("C:\\Root ", "C:\\Root \\a"), true);
  assert.strictEqual(paths.isInsideRoot("C:\\Root ", "C:\\Root\\a"), false);
  // validateDirectory does not trim: a trailing space is accepted verbatim.
  const dir = paths.validateDirectory("C:\\Users\\me ");
  expectOk(dir);
  assert.strictEqual(dir.ok === true ? dir.value : undefined, "C:\\Users\\me ");
});

// --- edge: drive letter without separator -----------------------------------

check("edge: a bare drive letter is treated like the drive root", function () {
  assert.strictEqual(paths.samePath("C:", "C:\\"), true);
  assert.strictEqual(paths.samePath("C:", "C:/"), true);
  // Documented behaviour: "C:" is drive-relative on Windows, yet it contains C:\a here.
  assert.strictEqual(paths.isInsideRoot("C:", "C:/a"), true);
  assert.strictEqual(paths.joinPath("C:", "leaf"), "C:" + SEP + "leaf");
  assert.strictEqual(paths.samePath("C:relative", "C:\\relative"), false);
  assert.strictEqual(paths.isInsideRoot("C:", "C:relative"), false);
  assert.strictEqual(paths.joinPath("C:relative", "leaf"), "C:relative" + SEP + "leaf");
});

// --- edge: mixed separators -------------------------------------------------

check("edge: mixed separators inside one path", function () {
  assert.strictEqual(paths.samePath("C:/Root\\sub/leaf", "C:\\Root\\sub\\leaf"), true);
  assert.strictEqual(paths.isInsideRoot("C:\\Root/a\\b/", "C:\\Root\\a\\b\\c"), true);
  assert.strictEqual(paths.isInsideRoot("C:\\Root/a", "C:\\Root\\a"), false);
  // joinPath normalises only the seams, never the interior of dir.
  assert.strictEqual(paths.joinPath("C:/Root\\sub", "leaf"), "C:/Root\\sub" + SEP + "leaf");
  assert.strictEqual(paths.joinPath("C:\\Root", "\\leaf"), "C:\\Root" + SEP + "leaf");
});

// --- edge: .. that cannot escape ---------------------------------------------

check("edge: .. is clamped at the root and never escapes", function () {
  assert.strictEqual(paths.isInsideRoot("C:\\Root", "C:\\Root\\a\\b\\..\\..\\c"), true);
  assert.strictEqual(paths.isInsideRoot("C:\\Root", "C:\\Root\\a\\..\\.."), false);
  assert.strictEqual(paths.isInsideRoot("C:\\Root", "C:\\Root\\..\\..\\..\\Root\\x"), true);
  assert.strictEqual(paths.samePath("C:\\Root\\a\\..\\b", "C:\\Root\\b"), true);
  assert.strictEqual(paths.samePath("C:\\..\\..\\Root", "C:\\Root"), true);
});

// --- edge: UNC share ---------------------------------------------------------

check("edge: UNC share with and without subfolder", function () {
  assert.strictEqual(paths.isInsideRoot("\\\\server\\share", "\\\\server\\share\\sub\\deep"), true);
  assert.strictEqual(paths.isInsideRoot("\\\\server\\share\\sub", "\\\\server\\share"), false);
  assert.strictEqual(paths.isInsideRoot("//server/share", "\\\\server\\share\\a"), true);
  assert.strictEqual(paths.samePath("\\\\server\\share\\sub", "//server/share/sub"), true);
  assert.strictEqual(paths.isInsideRoot("\\\\server\\share", "\\\\server\\share\\..\\x"), true);
  expectOk(paths.validateDirectory("\\\\server\\share"));
  expectOk(paths.validateDirectory("\\/server/share/inner"));
});

// --- edge: reserved names -----------------------------------------------------

check("edge: reserved device stems in any case, with extensions", function () {
  const reserved = ["con.txt", "Lpt1", "lpt9.md", "nul.dll", "CoN.dll", "aux.ini"];
  for (let i = 0; i < reserved.length; i += 1) {
    expectCode(paths.validateName(reserved[i]), "name.reservedWord");
  }
  const allowed = ["com0", "lpt10.txt", "conx.txt", "nulify"];
  for (let i = 0; i < allowed.length; i += 1) {
    expectOk(paths.validateName(allowed[i]));
  }
});

// --- edge: length boundary -----------------------------------------------------

check("edge: 64 UTF-16 units pass, 65 fail", function () {
  expectOk(paths.validateName("a".repeat(63) + "é"));
  expectCode(paths.validateName("a".repeat(64) + "é"), "name.tooLong");
  expectOk(paths.validateName("a".repeat(60) + ".txt"));
  expectCode(paths.validateName("a".repeat(61) + ".txt"), "name.tooLong");
});

// --- edge: control characters --------------------------------------------------

check("edge: control characters are rejected by names, lenient in directories", function () {
  expectCode(paths.validateName("a\u007fb"), "name.illegalChars");
  expectCode(paths.validateName("a\u0000b"), "name.illegalChars");
  expectCode(paths.validateDirectory("C:\\a\u0001b"), "path.notAbsolute");
  expectCode(paths.validateDirectory("C:\\a\tb"), "path.notAbsolute");
  // Asymmetry: DEL passes validateDirectory although validateName rejects it.
  expectOk(paths.validateDirectory("C:\\a\u007fb"));
  // Path helpers do not sanitise: a NUL is just another segment character.
  assert.strictEqual(paths.isInsideRoot("C:\\Root", "C:\\Root\\a\u0000b"), true);
});

// --- edge: slugify -------------------------------------------------------------

check("edge: slugify drops emoji and cleans accents plus spacing", function () {
  assert.strictEqual(paths.slugify("Hola 🎉 mundo"), "hola-mundo");
  assert.strictEqual(paths.slugify("🎉🎉"), "chat");
  assert.strictEqual(paths.slugify("  Árbol  de   Navidad 🎄 "), "arbol-de-navidad");
  assert.strictEqual(paths.slugify("e\u0301t\u00e9"), "ete");
  assert.strictEqual(paths.slugify("Ñandú_2026"), "nandu-2026");
});

// --- edge: workspaceName --------------------------------------------------------

check("edge: workspaceName falls back to today on an invalid date", function () {
  const name = paths.workspaceName(NaN, null, []);
  assert.match(name, /^\d{4}-\d{2}-\d{2}-chat$/);
  assert.notStrictEqual(name, "NaN-NaN-NaN-chat");
  const today = localDay(new Date());
  const tomorrow = localDay(new Date(Date.now() + 86400000));
  assert.ok(name === today + "-chat" || name === tomorrow + "-chat", name);
  assert.strictEqual(paths.workspaceName("2026-01-05", null, []).slice(-5), "-chat");
});

check("edge: 1000 collisions silently reuse a taken name", function () {
  const ms = new Date(2026, 0, 5, 12, 0, 0).getTime();
  const taken = [];
  for (let i = 0; i < 1000; i += 1) {
    taken.push(i === 0 ? "2026-01-05-chat" : "2026-01-05-chat-" + (i + 1));
  }
  const name = paths.workspaceName(ms, "chat", taken);
  assert.strictEqual(name, "2026-01-05-chat-999");
  assert.ok(taken.indexOf(name) !== -1, "the suffix loop gave up and returned a taken name");
});

// --- edge: joinPath -------------------------------------------------------------

check("edge: joinPath with empty pieces and drive roots", function () {
  assert.strictEqual(paths.joinPath("", ""), "");
  assert.strictEqual(paths.joinPath(null, undefined), "");
  assert.strictEqual(paths.joinPath("C:\\Root\\", ""), "C:\\Root");
  assert.strictEqual(paths.joinPath("\\\\server\\share\\", ""), "\\\\server\\share");
  assert.strictEqual(paths.joinPath("C:\\", "a"), "C:" + SEP + "a");
  assert.strictEqual(paths.joinPath("C:\\", "\\a"), "C:" + SEP + "a");
  // Documented quirk: emptying a drive root collapses "C:\" to "C:".
  assert.strictEqual(paths.joinPath("C:\\", ""), "C:");
});

// --- edge: invariants ------------------------------------------------------------

const CORPUS = [
  "C:\\Root",
  "C:\\Root\\a",
  "c:/root/A",
  "C:\\",
  "\\\\server\\share",
  "\\\\server\\share\\a",
  "C:\\Root\\a\\..\\b",
  "C:Root",
  "Root\\a",
  "",
  "C:",
];

const DIRS = ["C:\\", "C:\\Root", "C:\\Root\\", "C:", "", "\\", "\\\\server\\share", "\\\\server\\share\\"];
const LEAVES = ["a", "b", "chat 1", "..", ".", "a.b"];

check("property: isInsideRoot implies not samePath", function () {
  for (let i = 0; i < CORPUS.length; i += 1) {
    for (let j = 0; j < CORPUS.length; j += 1) {
      const root = CORPUS[i];
      const path = CORPUS[j];
      if (paths.isInsideRoot(root, path)) {
        assert.strictEqual(paths.samePath(root, path), false, "same path inside itself: " + root + " / " + path);
      }
    }
  }
});

check("property: samePath is symmetric", function () {
  for (let i = 0; i < CORPUS.length; i += 1) {
    for (let j = 0; j < CORPUS.length; j += 1) {
      const a = CORPUS[i];
      const b = CORPUS[j];
      assert.strictEqual(paths.samePath(a, b), paths.samePath(b, a), "asymmetric: " + a + " / " + b);
    }
  }
});

check("property: samePath is reflexive for non-empty paths", function () {
  for (let i = 0; i < CORPUS.length; i += 1) {
    const value = CORPUS[i];
    assert.strictEqual(paths.samePath(value, value), value.trim() !== "", "not reflexive: " + JSON.stringify(value));
  }
});

check("property: joinPath only ends with a separator when it is a bare root", function () {
  for (let i = 0; i < DIRS.length; i += 1) {
    for (let j = 0; j < LEAVES.length; j += 1) {
      const dir = DIRS[i];
      const leaf = LEAVES[j];
      const joined = paths.joinPath(dir, leaf);
      const endsWithSep = /[\\/]$/.test(joined);
      if (endsWithSep) {
        assert.match(joined, /^([a-zA-Z]:)?[\\/]$/, "unexpected trailing separator: " + JSON.stringify(joined));
      }
      // Idempotence: joining again does not duplicate the separator.
      assert.strictEqual(paths.joinPath(joined, leaf), joined + SEP + leaf, "unstable join: " + JSON.stringify(joined));
    }
  }
});

console.log("PASSES=" + passes + " FAILURES=" + failures);
process.exitCode = failures ? 1 : 0;