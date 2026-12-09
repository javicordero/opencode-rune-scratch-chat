"use strict";

// Pure tests for the palette actions the sidebar no longer carries: whether Adopt and Delete are
// offered, and that the settings switch really turns them off. No host.

const assert = require("assert");
const fs = require("fs");
const path = require("path");

const { canAdopt, canDelete } = require("../src/actions.js");
const { register } = require("../src/commands.js");

const ROOT = "C:\\Scratch Chat";
const AT_ROOT = { id: "s1", directory: ROOT, busy: false };
const IN_FOLDER = { id: "s2", directory: "C:\\Scratch Chat\\2026-12-08-chat", busy: false };
const OUTSIDE = { id: "s3", directory: "C:\\Other\\chat", busy: false };

let passes = 0;
let failures = 0;

function check(label, fn) {
  return Promise.resolve()
    .then(fn)
    .then(
      function () {
        passes += 1;
        console.log("ok - " + label);
      },
      function (err) {
        failures += 1;
        console.log("not ok - " + label);
        const lines = String((err && err.stack) || err).split("\n");
        console.log("  " + lines.slice(0, 3).join("\n  "));
      }
    );
}

function locales() {
  const dir = path.join(__dirname, "..", "locales");
  const read = (lang) => JSON.parse(fs.readFileSync(path.join(dir, lang + ".json"), "utf8"));
  return { en: read("en"), es: read("es") };
}

async function main() {
  await check("canAdopt: only a conversation at the root, not busy", async function () {
    assert.strictEqual(canAdopt(AT_ROOT, ROOT, true), true);
    assert.strictEqual(canAdopt(AT_ROOT, ROOT, undefined), true);
    assert.strictEqual(canAdopt({ id: "s", directory: ROOT, busy: true }, ROOT, true), false);
    assert.strictEqual(canAdopt(IN_FOLDER, ROOT, true), false);
    assert.strictEqual(canAdopt(OUTSIDE, ROOT, true), false);
    assert.strictEqual(canAdopt(null, ROOT, true), false);
    assert.strictEqual(canAdopt(AT_ROOT, "", true), false);
  });

  await check("canDelete: only a conversation folder strictly inside the root", async function () {
    assert.strictEqual(canDelete(IN_FOLDER, ROOT, true), true);
    assert.strictEqual(canDelete(AT_ROOT, ROOT, true), false, "the root itself is not a conversation folder");
    assert.strictEqual(canDelete(OUTSIDE, ROOT, true), false);
    assert.strictEqual(canDelete(null, ROOT, true), false);
    assert.strictEqual(canDelete(IN_FOLDER, "", true), false);
  });

  await check("the settings switch turns both actions off", async function () {
    assert.strictEqual(canAdopt(AT_ROOT, ROOT, false), false);
    assert.strictEqual(canDelete(IN_FOLDER, ROOT, false), false);
    assert.strictEqual(canAdopt(AT_ROOT, ROOT, true), true);
    assert.strictEqual(canDelete(IN_FOLDER, ROOT, true), true);
  });

  await check("the two sidebar rows and the command labels exist in en and es", async function () {
    const { en, es } = locales();
    assert.strictEqual(en["sidebar.new"], "New scratch session");
    assert.strictEqual(es["sidebar.new"], "Nueva sesión scratch");
    assert.strictEqual(en["sidebar.newProject"], "New project");
    assert.strictEqual(es["sidebar.newProject"], "Nuevo proyecto");
    for (const key of ["command.adopt.title", "command.adopt.description", "command.delete.title", "command.delete.description", "settings.showActions", "settings.showActions.description", "toast.projectNoGit"]) {
      assert.strictEqual(typeof en[key], "string", "en lacks " + key);
      assert.ok(en[key].trim() !== "", "en " + key + " is empty");
      assert.strictEqual(typeof es[key], "string", "es lacks " + key);
      assert.ok(es[key].trim() !== "", "es " + key + " is empty");
    }
    assert.strictEqual(en["command.adopt.title"], "Adopt into workspace…");
    assert.strictEqual(es["command.adopt.title"], "Adoptar en workspace…");
    assert.strictEqual(en["command.delete.title"], "Delete conversation…");
    assert.strictEqual(es["command.delete.title"], "Eliminar conversación…");
    for (const gone of ["section.title", "section.empty", "section.actions", "sidebar.header.tooltip", "settings.git", "settings.git.description", "dialog.project.git", "dialog.project.git.description", "dialog.project.description", "dialog.convert.description"]) {
      assert.ok(!(gone in en), "orphan key " + gone);
      assert.ok(!(gone in es), "orphan key " + gone + " (es)");
    }
  });

  await check("the palette registers six commands and the two new ones use the predicates", async function () {
    const added = [];
    const ctx = {
      GetService: function () {
        return { Error: function () {}, Info: function () {} };
      },
      AddCommand: function (command) {
        added.push(command);
      },
    };
    const calls = [];
    register(ctx, {
      t: function (key) {
        return key;
      },
      workspaces: {},
      projects: {},
      convert: {},
      state: {},
      group: {},
      ui: {
        canAdopt: function () {
          calls.push("adopt");
          return false;
        },
        canDelete: function () {
          calls.push("delete");
          return false;
        },
        openAdopt: function () {},
        openDelete: function () {},
        openConvert: function () {},
        canConvert: function () {
          return false;
        },
        openStartProject: function () {},
      },
    });
    const ids = added.map((c) => c.id).sort();
    assert.deepStrictEqual(ids, ["adopt", "convert", "delete", "new", "project", "settings"]);
    const adopt = added.find((c) => c.id === "adopt");
    const remove = added.find((c) => c.id === "delete");
    assert.strictEqual(adopt.enabled(), false);
    assert.strictEqual(remove.enabled(), false);
    assert.deepStrictEqual(calls, ["adopt", "delete"]);
    assert.strictEqual(typeof adopt.run, "function");
    assert.strictEqual(typeof remove.run, "function");
  });
}

main().then(
  function () {
    console.log("PASSES=" + passes + " FAILURES=" + failures);
    process.exitCode = failures === 0 ? 0 : 1;
  },
  function (err) {
    console.log("not ok - harness: " + String((err && err.stack) || err));
    process.exitCode = 1;
  }
);
