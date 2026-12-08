// Locale consistency: en/es must carry the same keys, and every t("...") used in the source must
// exist. Runs without the host.
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const read = (lang) => JSON.parse(fs.readFileSync(path.join(root, "locales", lang + ".json"), "utf8"));

const en = read("en");
const es = read("es");
const failures = [];

const enKeys = Object.keys(en).sort();
const esKeys = Object.keys(es).sort();
for (const k of enKeys) if (!(k in es)) failures.push("es is missing " + k);
for (const k of esKeys) if (!(k in en)) failures.push("en is missing " + k);
for (const k of enKeys) {
  if (typeof en[k] !== "string" || en[k].trim() === "") failures.push("en." + k + " is empty");
  if (k in es && (typeof es[k] !== "string" || es[k].trim() === "")) failures.push("es." + k + " is empty");
}

const used = new Set();
for (const file of [path.join(root, "init.js")].concat(
  fs.readdirSync(path.join(root, "src")).filter((f) => f.endsWith(".js")).map((f) => path.join(root, "src", f))
)) {
  const text = fs.readFileSync(file, "utf8");
  for (const m of text.matchAll(/\bt\("([a-zA-Z0-9_.]+)"/g)) used.add(m[1]);
  for (const m of text.matchAll(/\bT\("([a-zA-Z0-9_.]+)"/g)) used.add(m[1]);
}
for (const k of used) if (!(k in en)) failures.push("used but not defined: " + k);

// Every error code the modules can return must have copy, or the UI prints a raw key.
const codes = new Set();
for (const file of fs.readdirSync(path.join(root, "src")).filter((f) => f.endsWith(".js"))) {
  const text = fs.readFileSync(path.join(root, "src", file), "utf8");
  for (const m of text.matchAll(/code:\s*"([a-z]+\.[a-zA-Z]+)"/g)) codes.add(m[1]);
}
for (const c of codes) if (!("errors." + c in en)) failures.push("error code without copy: errors." + c);

for (const f of failures) console.log("FAIL " + f);
console.log("en=" + enKeys.length + " es=" + esKeys.length + " used=" + used.size + " codes=" + codes.size + " FAILURES=" + failures.length);
process.exitCode = failures.length === 0 ? 0 : 1;
