// Static contract check: every service name and ui.* node the plugin uses must exist in the
// host's declarations. Catches the typos that would otherwise only surface at runtime.
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const dts = fs.readFileSync(path.join(root, "types", "opencode.d.ts"), "utf8");
const files = [path.join(root, "init.js")].concat(
  fs.readdirSync(path.join(root, "src")).filter((f) => f.endsWith(".js")).map((f) => path.join(root, "src", f))
);

const failures = [];
let passes = 0;
function ok(name) { passes += 1; }
function fail(name, why) { failures.push(name + ": " + why); }

const services = new Set();
const svcRe = /GetService\(name: "([A-Za-z0-9]+)"\)/g;
let m;
while ((m = svcRe.exec(dts))) services.add(m[1]);
if (services.size === 0) fail("services", "no GetService overloads found in the declarations");

const libStart = dts.indexOf("interface UiLibrary");
const libEnd = dts.indexOf("\n}", libStart);
const lib = dts.slice(libStart, libEnd);
const nodes = new Set();
const nodeRe = /^ {4}([a-zA-Z]+)\(/gm;
while ((m = nodeRe.exec(lib))) nodes.add(m[1]);
if (nodes.size < 40) fail("ui nodes", "parsed only " + nodes.size + " nodes");

for (const file of files) {
  const text = fs.readFileSync(file, "utf8");
  const rel = path.relative(root, file);

  for (const use of text.matchAll(/GetService\("([^"]+)"\)/g)) {
    if (services.has(use[1])) ok(use[1]);
    else fail(rel + " GetService", use[1]);
  }

  // Only when the module draws: a file that never mentions ui has nothing to check.
  if (/require\("@opencode\/ui"\)/.test(text)) {
    for (const use of text.matchAll(/\bui\.([a-zA-Z]+)\(/g)) {
      if (nodes.has(use[1])) ok(use[1]);
      else fail(rel + " ui." + use[1], "not in UiLibrary");
    }
  }

  for (const req of text.matchAll(/require\("\.\/([^"]+)"\)/g)) {
    const target = path.join(path.dirname(file), req[1]);
    const candidates = [target + ".js", path.join(target, "index.js"), target];
    if (candidates.some((c) => fs.existsSync(c))) ok(req[1]);
    else fail(rel + " require", req[1]);
  }
}

for (const f of failures) console.log("FAIL " + f);
console.log("PASSES=" + passes + " FAILURES=" + failures.length);
process.exitCode = failures.length === 0 ? 0 : 1;
