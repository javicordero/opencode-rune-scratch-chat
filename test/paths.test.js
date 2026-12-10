"use strict";

// Pure unit tests for src/paths.js: no framework, no host.
// Platform-dependent helpers run through createPathRules(...), so the win32, darwin and
// linux cases all execute on any machine (this suite runs on Windows today).

const assert = require("assert");
const paths = require("../src/paths.js");

const WIN_RULES = paths.createPathRules("win32");
const MAC_RULES = paths.createPathRules("darwin");
const POSIX_RULES = paths.createPathRules("linux");
const RULES = { win32: WIN_RULES, darwin: MAC_RULES, linux: POSIX_RULES };
const PLATFORMS = ["win32", "darwin", "linux"];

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

function perPlatform(label, fn) {
  for (let i = 0; i < PLATFORMS.length; i += 1) {
    const platform = PLATFORMS[i];
    check(label + " [" + platform + "]", function () {
      fn(RULES[platform], platform);
    });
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

// Windows-shaped text, built on any host.
const B = "\\";
function W(path) {
  return path.replace(/\//g, B);
}
function U(path) {
  return B + B + W(path);
}
function same(value) {
  return { win32: value, darwin: value, linux: value };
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

// --- host bindings ---------------------------------------------------------

check("host: the exported helpers follow process.platform", function () {
  const host = paths.createPathRules(process.platform);
  assert.strictEqual(paths.joinPath("relative", "chat"), host.joinPath("relative", "chat"));
  assert.strictEqual(paths.parentPath("/home/user"), host.parentPath("/home/user"));
  assert.strictEqual(paths.samePath("A/b", "a/B"), host.samePath("A/b", "a/B"));
  assert.strictEqual(paths.validateDirectory("/unix/path").ok, host.validateDirectory("/unix/path").ok);
  assert.strictEqual(paths.isInsideRoot("/", "/etc"), host.isInsideRoot("/", "/etc"));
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

check("isInsideRoot: case-insensitive on win32, exact elsewhere", function () {
  assert.strictEqual(WIN_RULES.isInsideRoot("C:\\Root", "c:\\root\\sub"), true);
  assert.strictEqual(WIN_RULES.isInsideRoot("c:\\ROOT", "C:\\Root\\Sub"), true);
  assert.strictEqual(WIN_RULES.isInsideRoot("C:\\Root", "c:\\root2\\sub"), false);
  assert.strictEqual(POSIX_RULES.isInsideRoot("C:\\Root", "c:\\root\\sub"), false);
  // macOS APFS is usually case-insensitive, but sameSegment stays exact outside win32.
  assert.strictEqual(MAC_RULES.isInsideRoot("C:\\Root", "c:\\root\\sub"), false);
});

check("isInsideRoot: drive root and UNC share", function () {
  assert.strictEqual(paths.isInsideRoot("C:\\", "C:\\a"), true);
  assert.strictEqual(paths.isInsideRoot("C:\\", "C:\\"), false);
  assert.strictEqual(paths.isInsideRoot("\\\\server\\share", "\\\\server\\share\\dir"), true);
  assert.strictEqual(paths.isInsideRoot("\\\\server\\share", "\\\\server\\share2\\dir"), false);
});

check("isInsideRoot: UNC share cannot be escaped with .. on Windows", function () {
  // ".." clamps at the UNC server/share pair on Windows; POSIX has no UNC root and only clamps at "/".
  assert.strictEqual(WIN_RULES.isInsideRoot("\\\\server\\share", "\\\\server\\share\\..\\other"), true);
  assert.strictEqual(POSIX_RULES.isInsideRoot("\\\\server\\share", "\\\\server\\share\\..\\other"), false);
  assert.strictEqual(WIN_RULES.isInsideRoot("\\\\server\\share\\dir", "\\\\server\\share\\dir\\sub"), true);
  assert.strictEqual(WIN_RULES.isInsideRoot("\\\\server\\share", "\\\\SERVER\\SHARE\\dir"), true);
  assert.strictEqual(POSIX_RULES.isInsideRoot("\\\\server\\share", "\\\\SERVER\\SHARE\\dir"), false);
  assert.strictEqual(WIN_RULES.isInsideRoot("\\\\server\\share", "C:\\share\\dir"), false);
});

check("isInsideRoot: other drives and bad input are outside", function () {
  assert.strictEqual(paths.isInsideRoot("C:\\Root", "D:\\Root\\a"), false);
  assert.strictEqual(paths.isInsideRoot("", "C:\\Root\\a"), false);
  assert.strictEqual(paths.isInsideRoot(null, "C:\\Root\\a"), false);
  assert.strictEqual(paths.isInsideRoot("C:\\Root", ""), false);
  assert.strictEqual(paths.isInsideRoot("C:\\Root", "Root\\a"), false);
});

// --- samePath --------------------------------------------------------------

check("samePath: separator and trailing slash insensitive", function () {
  assert.strictEqual(paths.samePath("C:\\Root\\", "C:\\Root"), true);
  assert.strictEqual(paths.samePath("C:\\Root\\a", "C:/Root/a"), true);
});

check("samePath: case folds on win32 only", function () {
  assert.strictEqual(WIN_RULES.samePath("C:\\Root\\A", "c:\\root\\a"), true);
  assert.strictEqual(MAC_RULES.samePath("C:\\Root\\A", "c:\\root\\a"), false);
  assert.strictEqual(POSIX_RULES.samePath("C:\\Root\\A", "c:\\root\\a"), false);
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

check("parentPath: keeps the POSIX root on POSIX", function () {
  assert.strictEqual(POSIX_RULES.parentPath("/home/user/chat"), "/home/user");
  assert.strictEqual(POSIX_RULES.parentPath("/home/user/chat/"), "/home/user");
  assert.strictEqual(POSIX_RULES.parentPath("/home"), "/");
  assert.strictEqual(POSIX_RULES.parentPath("/"), "");
  assert.strictEqual(POSIX_RULES.parentPath("//a"), "/");
  assert.strictEqual(POSIX_RULES.parentPath("//server/share/team"), "/server/share");
  assert.strictEqual(MAC_RULES.parentPath("/Users/me/chat"), "/Users/me");
  // The same text on Windows: "/home" is relative, "//a" is a UNC pair.
  assert.strictEqual(WIN_RULES.parentPath("/home/user/chat"), "home/user");
  assert.strictEqual(WIN_RULES.parentPath("/home"), "");
  assert.strictEqual(WIN_RULES.parentPath("//a"), "");
  assert.strictEqual(WIN_RULES.parentPath("//server/share/team"), "//server/share");
});

check("parentPath: trims the whole text first, so a trailing space vanishes", function () {
  assert.strictEqual(paths.parentPath("C:\\Users\\me "), "C:\\Users");
  assert.strictEqual(paths.parentPath("C:\\Users\\me\\ "), "C:\\Users");
  assert.strictEqual(paths.parentPath("   "), "");
});

// --- joinPath --------------------------------------------------------------

check("joinPath: drive bases join with a backslash on every platform", function () {
  assert.strictEqual(paths.joinPath("C:\\Root", "chat"), "C:\\Root\\chat");
  assert.strictEqual(paths.joinPath("C:\\Root\\", "chat"), "C:\\Root\\chat");
  assert.strictEqual(paths.joinPath("", "chat"), "chat");
  assert.strictEqual(paths.joinPath("C:\\Root", "\\chat"), "C:\\Root\\chat");
});

check("joinPath: relative bases use the platform separator", function () {
  assert.strictEqual(WIN_RULES.joinPath("relative", "chat"), "relative\\chat");
  assert.strictEqual(POSIX_RULES.joinPath("relative", "chat"), "relative/chat");
  assert.strictEqual(MAC_RULES.joinPath("relative", "chat"), "relative/chat");
  assert.strictEqual(WIN_RULES.joinPath("", "chat"), "chat");
  assert.strictEqual(POSIX_RULES.joinPath("/", "chat"), "/chat");
});

check("joinPath: UNC base keeps its share", function () {
  assert.strictEqual(paths.joinPath("\\\\server\\share", "chat"), "\\\\server\\share\\chat");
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

check("validateName: the policy is global so a name stays usable on every platform", function () {
  // Not platform-parameterised on purpose: a folder made on macOS/Linux can be opened on Windows.
  ["CON", "con.txt", "a:b", "a*b", "name."].forEach(function (name) {
    assert.strictEqual(paths.validateName(name).ok, false, name);
  });
});

check("RESERVED_WORDS: 4 devices plus COM1-9 and LPT1-9", function () {
  assert.strictEqual(paths.RESERVED_WORDS.length, 22);
  ["CON", "PRN", "AUX", "NUL", "COM1", "COM9", "LPT1", "LPT9"].forEach(function (word) {
    assert.ok(paths.RESERVED_WORDS.indexOf(word) !== -1, word);
  });
});

// --- validateDirectory -----------------------------------------------------

check("validateDirectory: Windows drive and UNC paths pass on win32", function () {
  const drive = WIN_RULES.validateDirectory("C:\\Users\\me\\Scratch Chat");
  expectOk(drive);
  assert.strictEqual(drive.value, "C:\\Users\\me\\Scratch Chat");
  expectOk(WIN_RULES.validateDirectory("C:/Users/me/Scratch Chat"));
  expectOk(WIN_RULES.validateDirectory("\\\\server\\share\\dir"));
});

check("validateDirectory: POSIX absolute paths pass on posix", function () {
  expectOk(POSIX_RULES.validateDirectory("/"));
  expectOk(POSIX_RULES.validateDirectory("/unix/path"));
  expectOk(POSIX_RULES.validateDirectory("/Users/me/Scratch Chat"));
  expectOk(MAC_RULES.validateDirectory("/Volumes/External/chat"));
});

check("validateDirectory: relative and drive-only paths fail everywhere", function () {
  for (let i = 0; i < PLATFORMS.length; i += 1) {
    const rules = RULES[PLATFORMS[i]];
    expectCode(rules.validateDirectory("relative\\path"), "path.notAbsolute");
    expectCode(rules.validateDirectory("C:"), "path.notAbsolute");
    expectCode(rules.validateDirectory("C:relative"), "path.notAbsolute");
    expectCode(rules.validateDirectory("~"), "path.notAbsolute");
    expectCode(rules.validateDirectory("\\\\server"), "path.notAbsolute");
  }
});

check("validateDirectory: each platform rejects the other style", function () {
  expectCode(WIN_RULES.validateDirectory("/unix/path"), "path.notAbsolute");
  expectCode(POSIX_RULES.validateDirectory("C:\\Users\\me"), "path.notAbsolute");
  expectCode(POSIX_RULES.validateDirectory("\\\\server\\share"), "path.notAbsolute");
  // "//server/share" starts with "/" so POSIX accepts it; Windows reads it as UNC too.
  expectOk(POSIX_RULES.validateDirectory("//server/share"));
  expectOk(WIN_RULES.validateDirectory("//server/share"));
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
  const dir = WIN_RULES.validateDirectory("C:\\Users\\me ");
  expectOk(dir);
  assert.strictEqual(dir.ok === true ? dir.value : undefined, "C:\\Users\\me ");
  const posix = POSIX_RULES.validateDirectory("/Users/me ");
  expectOk(posix);
  assert.strictEqual(posix.ok === true ? posix.value : undefined, "/Users/me ");
});

// --- edge: drive letter without separator -----------------------------------

check("edge: a bare drive letter is treated like the drive root", function () {
  assert.strictEqual(paths.samePath("C:", "C:\\"), true);
  assert.strictEqual(paths.samePath("C:", "C:/"), true);
  // Documented behaviour: "C:" is drive-relative on Windows, yet it contains C:\a here.
  assert.strictEqual(paths.isInsideRoot("C:", "C:/a"), true);
  assert.strictEqual(paths.joinPath("C:", "leaf"), "C:\\leaf");
  assert.strictEqual(paths.samePath("C:relative", "C:\\relative"), false);
  assert.strictEqual(paths.isInsideRoot("C:", "C:relative"), false);
  // A drive-looking base keeps a backslash even on POSIX.
  assert.strictEqual(paths.joinPath("C:relative", "leaf"), "C:relative\\leaf");
  assert.strictEqual(POSIX_RULES.joinPath("C:", "leaf"), "C:\\leaf");
});

// --- edge: mixed separators -------------------------------------------------

check("edge: mixed separators inside one path", function () {
  assert.strictEqual(paths.samePath("C:/Root\\sub/leaf", "C:\\Root\\sub\\leaf"), true);
  assert.strictEqual(paths.isInsideRoot("C:\\Root/a\\b/", "C:\\Root\\a\\b\\c"), true);
  assert.strictEqual(paths.isInsideRoot("C:\\Root/a", "C:\\Root\\a"), false);
  // joinPath normalises only the seams, never the interior of dir.
  assert.strictEqual(paths.joinPath("C:/Root\\sub", "leaf"), "C:/Root\\sub\\leaf");
  assert.strictEqual(paths.joinPath("C:\\Root", "\\leaf"), "C:\\Root\\leaf");
});

// --- edge: .. that cannot escape ---------------------------------------------

check("edge: .. is clamped at the root and never escapes", function () {
  assert.strictEqual(WIN_RULES.isInsideRoot("C:\\Root", "C:\\Root\\a\\b\\..\\..\\c"), true);
  assert.strictEqual(WIN_RULES.isInsideRoot("C:\\Root", "C:\\Root\\a\\..\\.."), false);
  assert.strictEqual(WIN_RULES.isInsideRoot("C:\\Root", "C:\\Root\\..\\..\\..\\Root\\x"), true);
  assert.strictEqual(POSIX_RULES.isInsideRoot("C:\\Root", "C:\\Root\\..\\..\\..\\Root\\x"), false);
  assert.strictEqual(WIN_RULES.samePath("C:\\Root\\a\\..\\b", "C:\\Root\\b"), true);
  assert.strictEqual(WIN_RULES.samePath("C:\\..\\..\\Root", "C:\\Root"), true);
  assert.strictEqual(POSIX_RULES.samePath("C:\\..\\..\\Root", "C:\\Root"), false);
});

// --- edge: UNC share ---------------------------------------------------------

check("edge: UNC share with and without subfolder", function () {
  assert.strictEqual(WIN_RULES.isInsideRoot("\\\\server\\share", "\\\\server\\share\\sub\\deep"), true);
  assert.strictEqual(WIN_RULES.isInsideRoot("\\\\server\\share\\sub", "\\\\server\\share"), false);
  assert.strictEqual(WIN_RULES.isInsideRoot("//server/share", "\\\\server\\share\\a"), true);
  assert.strictEqual(WIN_RULES.samePath("\\\\server\\share\\sub", "//server/share/sub"), true);
  assert.strictEqual(POSIX_RULES.samePath("\\\\server\\share\\sub", "//server/share/sub"), true);
  assert.strictEqual(WIN_RULES.isInsideRoot("\\\\server\\share", "\\\\server\\share\\..\\x"), true);
  assert.strictEqual(POSIX_RULES.isInsideRoot("\\\\server\\share", "\\\\server\\share\\..\\x"), false);
  expectOk(WIN_RULES.validateDirectory("\\\\server\\share"));
  expectOk(WIN_RULES.validateDirectory("\\/server/share/inner"));
  expectOk(POSIX_RULES.validateDirectory("/server/share/inner"));
  expectCode(POSIX_RULES.validateDirectory("\\\\server\\share"), "path.notAbsolute");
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
  expectCode(WIN_RULES.validateDirectory("C:\\a\u0001b"), "path.notAbsolute");
  expectCode(WIN_RULES.validateDirectory("C:\\a\tb"), "path.notAbsolute");
  expectCode(POSIX_RULES.validateDirectory("/a\u0001b"), "path.notAbsolute");
  expectCode(POSIX_RULES.validateDirectory("/a\tb"), "path.notAbsolute");
  // Asymmetry: DEL passes validateDirectory although validateName rejects it.
  expectOk(WIN_RULES.validateDirectory("C:\\a\u007fb"));
  expectOk(POSIX_RULES.validateDirectory("/a\u007fb"));
  // Path helpers do not sanitise: a NUL is just another segment character.
  assert.strictEqual(WIN_RULES.isInsideRoot("C:\\Root", "C:\\Root\\a\u0000b"), true);
  assert.strictEqual(POSIX_RULES.isInsideRoot("/Root", "/Root/a\u0000b"), true);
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
  assert.strictEqual(paths.joinPath("C:\\", "a"), "C:\\a");
  assert.strictEqual(paths.joinPath("C:\\", "\\a"), "C:\\a");
  // Documented quirk: emptying a drive root collapses "C:\" to "C:".
  assert.strictEqual(paths.joinPath("C:\\", ""), "C:");
});

// --- platform matrix (ported from V2 paths.platform.test.ts) --------------------

check("matrix: separator per platform", function () {
  assert.strictEqual(WIN_RULES.separator, "\\");
  assert.strictEqual(MAC_RULES.separator, "/");
  assert.strictEqual(POSIX_RULES.separator, "/");
});

check("matrix: sameSegment folds case on win32 only", function () {
  assert.strictEqual(WIN_RULES.sameSegment("Foo", "foo"), true);
  // APFS is usually case-insensitive, but Rune keeps exact matching outside win32.
  assert.strictEqual(MAC_RULES.sameSegment("Foo", "foo"), false);
  assert.strictEqual(POSIX_RULES.sameSegment("Foo", "foo"), false);
});

const DIRECTORY_CASES = [
  { path: W("C:/Users/me"), ok: { win32: true, darwin: false, linux: false } },
  { path: "C:/Users/me", ok: { win32: true, darwin: false, linux: false } },
  { path: U("server/share/dir"), ok: { win32: true, darwin: false, linux: false } },
  { path: "//server/share", ok: same(true) },
  { path: "/unix/path", ok: { win32: false, darwin: true, linux: true } },
  { path: "/", ok: { win32: false, darwin: true, linux: true } },
  { path: "/home/me/Scratch Chat", ok: { win32: false, darwin: true, linux: true } },
  { path: W("relative/path"), ok: same(false) },
  { path: "relative/path", ok: same(false) },
  { path: "C:", ok: same(false) },
  { path: "C:relative", ok: same(false) },
  { path: "~", ok: same(false) },
  { path: "~/chat", ok: same(false) },
  { path: B + B + "server", ok: same(false) },
  { path: "", ok: same(false) },
  { path: "   ", ok: same(false) },
  { path: null, ok: same(false) },
  { path: W("C:/bad*path"), ok: same(false) },
  { path: "/bad?path", ok: same(false) },
  { path: "/bad\u0001path", ok: same(false) },
];

perPlatform("matrix: validateDirectory", function (rules, platform) {
  for (let i = 0; i < DIRECTORY_CASES.length; i += 1) {
    const entry = DIRECTORY_CASES[i];
    const result = rules.validateDirectory(entry.path);
    if (entry.ok[platform]) {
      expectOk(result);
      assert.strictEqual(result.ok === true ? result.value : undefined, entry.path);
    } else {
      expectCode(result, "path.notAbsolute");
    }
  }
});

const PARENT_CASES = [
  { path: W("C:/Users/me/Downloads"), parent: same(W("C:/Users/me")) },
  { path: W("C:/Users/me/Downloads") + B, parent: same(W("C:/Users/me")) },
  { path: "C:/Users/me/Downloads", parent: same("C:/Users/me") },
  { path: W("C:/Users"), parent: same(W("C:/")) },
  { path: W("C:/"), parent: same("") },
  { path: "C:", parent: same("") },
  { path: U("server/share"), parent: same("") },
  { path: U("server/share/team"), parent: same(U("server/share")) },
  { path: "/home/user/chat", parent: { win32: "home/user", darwin: "/home/user", linux: "/home/user" } },
  { path: "/home", parent: { win32: "", darwin: "/", linux: "/" } },
  { path: "/", parent: same("") },
  { path: "//a", parent: { win32: "", darwin: "/", linux: "/" } },
  { path: "//server/share/team", parent: { win32: "//server/share", darwin: "/server/share", linux: "/server/share" } },
  { path: "relative/path", parent: same("relative") },
  { path: "", parent: same("") },
  { path: null, parent: same("") },
];

perPlatform("matrix: parentPath", function (rules, platform) {
  for (let i = 0; i < PARENT_CASES.length; i += 1) {
    const entry = PARENT_CASES[i];
    assert.strictEqual(rules.parentPath(entry.path), entry.parent[platform], JSON.stringify(entry.path));
  }
});

const INSIDE_CASES = [
  { root: W("C:/Root"), path: W("C:/Root/a"), inside: same(true) },
  { root: W("C:/Root"), path: W("C:/Root"), inside: same(false) },
  { root: W("C:/Root"), path: W("C:/Root2/a"), inside: same(false) },
  { root: W("C:/Root"), path: W("C:/Root/a/../b"), inside: same(true) },
  { root: W("C:/Root"), path: W("C:/Root/../Other"), inside: same(false) },
  { root: W("C:/Root"), path: W("C:/Root/../../../Root/x"), inside: { win32: true, darwin: false, linux: false } },
  { root: "/", path: "/etc", inside: { win32: false, darwin: true, linux: true } },
  { root: "/", path: "/", inside: same(false) },
  { root: "/", path: "/..", inside: same(false) },
  { root: "/", path: "etc", inside: same(false) },
  { root: "/", path: "//etc", inside: { win32: false, darwin: true, linux: true } },
  { root: "/home", path: "/home/user", inside: same(true) },
  { root: U("server/share"), path: U("server/share/../other"), inside: { win32: true, darwin: false, linux: false } },
  { root: "//server/share", path: "//server/share/../x", inside: { win32: true, darwin: false, linux: false } },
  { root: U("server/share"), path: U("server/share/dir"), inside: same(true) },
];

perPlatform("matrix: isInsideRoot", function (rules, platform) {
  for (let i = 0; i < INSIDE_CASES.length; i += 1) {
    const entry = INSIDE_CASES[i];
    assert.strictEqual(
      rules.isInsideRoot(entry.root, entry.path),
      entry.inside[platform],
      JSON.stringify(entry.root) + " -> " + JSON.stringify(entry.path)
    );
  }
});

// V2 folds case (and NFC-normalises) on darwin because APFS usually does; Rune keeps exact
// matching outside win32, so darwin here matches linux. Documented in src/paths.js.
const FOLD_CASES = [
  { root: W("C:/Root"), path: W("c:/root/sub"), inside: { win32: true, darwin: false, linux: false } },
  { root: "/Users/Me", path: "/users/me/x", inside: { win32: true, darwin: false, linux: false } },
  {
    root: "/Users/Caf" + String.fromCharCode(0xe9),
    path: "/Users/Cafe" + String.fromCharCode(0x301) + "/x",
    inside: { win32: false, darwin: false, linux: false },
  },
];

perPlatform("matrix: isInsideRoot case folding", function (rules, platform) {
  for (let i = 0; i < FOLD_CASES.length; i += 1) {
    const entry = FOLD_CASES[i];
    assert.strictEqual(
      rules.isInsideRoot(entry.root, entry.path),
      entry.inside[platform],
      JSON.stringify(entry.root) + " -> " + JSON.stringify(entry.path)
    );
  }
});

const SAME_CASES = [
  { a: W("C:/Root/A"), b: W("c:/root/a"), same: { win32: true, darwin: false, linux: false } },
  { a: W("C:/Root/a"), b: "C:/Root/a", same: same(true) },
  {
    a: "/Users/Caf" + String.fromCharCode(0xe9),
    b: "/users/cafe" + String.fromCharCode(0x301),
    same: { win32: false, darwin: false, linux: false },
  },
  { a: U("server/share/sub"), b: "//server/share/sub", same: same(true) },
];

perPlatform("matrix: samePath case folding", function (rules, platform) {
  for (let i = 0; i < SAME_CASES.length; i += 1) {
    const entry = SAME_CASES[i];
    assert.strictEqual(rules.samePath(entry.a, entry.b), entry.same[platform], entry.a + " / " + entry.b);
  }
});

const JOIN_CASES = [
  { dir: W("C:/Root"), name: "chat", joined: same(W("C:/Root/chat")) },
  { dir: "C:/Root", name: "chat", joined: same("C:/Root" + B + "chat") },
  { dir: "C:", name: "leaf", joined: same(W("C:/leaf")) },
  { dir: U("server/share"), name: "chat", joined: same(U("server/share/chat")) },
  {
    dir: "//server/share",
    name: "chat",
    joined: { win32: "//server/share" + B + "chat", darwin: "//server/share/chat", linux: "//server/share/chat" },
  },
  { dir: "/home/user", name: "chat", joined: same("/home/user/chat") },
  { dir: "/", name: "chat", joined: same("/chat") },
  { dir: "relative", name: "chat", joined: { win32: W("relative/chat"), darwin: "relative/chat", linux: "relative/chat" } },
  { dir: "", name: "chat", joined: same("chat") },
  { dir: W("C:/Root") + B, name: B + "chat", joined: same(W("C:/Root/chat")) },
  { dir: W("C:/Root"), name: "", joined: same(W("C:/Root")) },
  { dir: null, name: "chat", joined: same("chat") },
];

perPlatform("matrix: joinPath", function (rules, platform) {
  for (let i = 0; i < JOIN_CASES.length; i += 1) {
    const entry = JOIN_CASES[i];
    assert.strictEqual(
      rules.joinPath(entry.dir, entry.name),
      entry.joined[platform],
      JSON.stringify(entry.dir) + " + " + JSON.stringify(entry.name)
    );
  }
});

// --- invariants ------------------------------------------------------------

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

const DIRS = ["C:\\", "C:\\Root", "C:\\Root\\", "C:", "", "\\", "/", "\\\\server\\share", "\\\\server\\share\\"];
const LEAVES = ["a", "b", "chat 1", "..", ".", "a.b"];

function joinSeparatorFor(rules, base) {
  if (/^[a-z]:/i.test(base) || base.startsWith("\\\\")) return "\\";
  if (base.startsWith("/")) return rules.platform === "win32" && base.startsWith("//") ? "\\" : "/";
  return rules.separator;
}

perPlatform("property: isInsideRoot implies not samePath", function (rules) {
  for (let i = 0; i < CORPUS.length; i += 1) {
    for (let j = 0; j < CORPUS.length; j += 1) {
      const root = CORPUS[i];
      const path = CORPUS[j];
      if (rules.isInsideRoot(root, path)) {
        assert.strictEqual(rules.samePath(root, path), false, "same path inside itself: " + root + " / " + path);
      }
    }
  }
});

perPlatform("property: samePath is symmetric", function (rules) {
  for (let i = 0; i < CORPUS.length; i += 1) {
    for (let j = 0; j < CORPUS.length; j += 1) {
      const a = CORPUS[i];
      const b = CORPUS[j];
      assert.strictEqual(rules.samePath(a, b), rules.samePath(b, a), "asymmetric: " + a + " / " + b);
    }
  }
});

perPlatform("property: samePath is reflexive for non-empty paths", function (rules) {
  for (let i = 0; i < CORPUS.length; i += 1) {
    const value = CORPUS[i];
    assert.strictEqual(rules.samePath(value, value), value.trim() !== "", "not reflexive: " + JSON.stringify(value));
  }
});

perPlatform("property: joinPath only ends with a separator when it is a bare root", function (rules) {
  for (let i = 0; i < DIRS.length; i += 1) {
    for (let j = 0; j < LEAVES.length; j += 1) {
      const dir = DIRS[i];
      const leaf = LEAVES[j];
      const joined = rules.joinPath(dir, leaf);
      const endsWithSep = /[\\/]$/.test(joined);
      if (endsWithSep) {
        assert.match(joined, /^([a-zA-Z]:)?[\\/]$/, "unexpected trailing separator: " + JSON.stringify(joined));
      }
      // Idempotence: joining again does not duplicate the separator.
      assert.strictEqual(
        rules.joinPath(joined, leaf),
        joined + joinSeparatorFor(rules, joined) + leaf,
        "unstable join: " + JSON.stringify(joined)
      );
    }
  }
});

// --- configurePlatform (host injection) -------------------------------------

function hostPlatformName() {
  return typeof process !== "undefined" && process && process.platform ? process.platform : "win32";
}

check("configurePlatform: without calling it the default rules stay", function () {
  const expected = paths.createPathRules(hostPlatformName());
  assert.strictEqual(paths.joinPath("relative", "chat"), expected.joinPath("relative", "chat"));
  assert.strictEqual(paths.parentPath("/home/user"), expected.parentPath("/home/user"));
  assert.strictEqual(paths.samePath("A/b", "a/B"), expected.samePath("A/b", "a/B"));
  assert.strictEqual(paths.validateDirectory("/unix/path").ok, expected.validateDirectory("/unix/path").ok);
  assert.strictEqual(paths.isInsideRoot("/", "/etc"), expected.isInsideRoot("/", "/etc"));
});

check("configurePlatform: switches the exports to POSIX rules", function () {
  try {
    assert.strictEqual(paths.configurePlatform("linux"), true);
    assert.strictEqual(paths.currentPlatform(), "linux");
    assert.strictEqual(paths.joinPath("relative", "chat"), "relative/chat");
    assert.strictEqual(paths.parentPath("/home/user"), "/home");
    expectOk(paths.validateDirectory("/unix/path"));
    expectCode(paths.validateDirectory("C:\\Users\\me"), "path.notAbsolute");
    assert.strictEqual(paths.samePath("A/b", "a/B"), false);
  } finally {
    paths.configurePlatform(hostPlatformName());
  }
  assert.strictEqual(
    paths.joinPath("relative", "chat"),
    paths.createPathRules(hostPlatformName()).joinPath("relative", "chat")
  );
});

check("configurePlatform: host spellings map to path platforms", function () {
  try {
    assert.strictEqual(paths.configurePlatform("macos"), true);
    assert.strictEqual(paths.currentPlatform(), "darwin");
    assert.strictEqual(paths.parentPath("/Users/me/chat"), "/Users/me");
    assert.strictEqual(paths.configurePlatform("windows"), true);
    assert.strictEqual(paths.currentPlatform(), "win32");
    expectCode(paths.validateDirectory("/x"), "path.notAbsolute");
    expectOk(paths.validateDirectory("C:\\x"));
  } finally {
    paths.configurePlatform(hostPlatformName());
  }
});

check("configurePlatform: web and unknown names leave the rules unchanged", function () {
  const before = paths.currentPlatform();
  try {
    assert.strictEqual(paths.configurePlatform("web"), false);
    assert.strictEqual(paths.currentPlatform(), before);
    assert.strictEqual(paths.configurePlatform("plan9"), false);
    assert.strictEqual(paths.configurePlatform(null), false);
    assert.strictEqual(paths.configurePlatform(""), false);
    assert.strictEqual(paths.currentPlatform(), before);
  } finally {
    paths.configurePlatform(hostPlatformName());
  }
});

check("configurePlatform: destructured helpers follow the change", function () {
  const { joinPath, parentPath } = paths;
  try {
    paths.configurePlatform("darwin");
    assert.strictEqual(joinPath("relative", "chat"), "relative/chat");
    assert.strictEqual(parentPath("/Users/me"), "/Users");
  } finally {
    paths.configurePlatform(hostPlatformName());
  }
});

console.log("PASSES=" + passes + " FAILURES=" + failures);
process.exitCode = failures ? 1 : 0;