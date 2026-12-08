"use strict";

// Pure unit tests for Convert to Project: the wire payload of a move, the conversion target
// checks, and which dialog field an error belongs to. No host, no filesystem.

const assert = require("assert");
const fs = require("fs");
const path = require("path");

const { createSdk } = require("../src/sdk.js");
const { createConvert, errorField } = require("../src/convert.js");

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

function expectCode(result, expected) {
  assert.ok(result, "no Result returned");
  assert.strictEqual(result.ok, false, "expected a failure, got " + JSON.stringify(result));
  assert.strictEqual(result.code, expected, "expected code " + expected);
}

const ROOT = "C:\\Scratch Root";
const FROM = "C:\\Scratch Root\\2026-12-08-chat";
const OUT = "C:\\Out";
const TO = "C:\\Out\\2026-12-08-chat";
const SESSION = { id: "ses_convert", directory: FROM, busy: false };

function makeFs(existing) {
  const present = new Set(existing || []);
  const calls = { copyTree: [], removed: null };
  return {
    calls: calls,
    exists: async function (target) {
      return present.has(target);
    },
    copyTree: async function (src, dst) {
      calls.copyTree.push([src, dst]);
      return { ok: true, value: undefined };
    },
    isDirectory: async function () {
      return true;
    },
    gitInit: async function () {
      return { ok: true, value: undefined };
    },
    removeTree: async function (target) {
      calls.removed = target;
      return { ok: true, value: undefined };
    },
  };
}

function makeConvert(fsImpl, sdkImpl) {
  return createConvert({
    sdk: sdkImpl,
    fs: fsImpl,
    state: {
      settings: function () {
        return { root: ROOT };
      },
    },
    Sessions: {
      Get: function () {
        return SESSION;
      },
    },
  });
}

function sdkOk() {
  const moves = [];
  return {
    moves: moves,
    moveSession: async function (id, directory) {
      moves.push({ id: id, directory: directory });
      return { ok: true, value: undefined };
    },
    getSession: async function () {
      return { ok: true, value: { directory: TO } };
    },
  };
}

async function main() {
  await check("moveSession sends a flat {directory}, not {location:{directory}}", async function () {
    const calls = [];
    const sdk = createSdk({
      EncodeUri: function (value) {
        return encodeURIComponent(value);
      },
      RequestAsync: async function (method, url, body) {
        calls.push({ method: method, url: url, body: body });
        return { ok: true, status: 204, json: undefined, text: "" };
      },
    });
    const moved = await sdk.moveSession("ses_1", TO);
    assert.ok(moved.ok, "move reported " + JSON.stringify(moved));
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(calls[0].method, "POST");
    assert.strictEqual(calls[0].url, "/api/session/ses_1/move");
    assert.deepStrictEqual(calls[0].body, { directory: TO });
  });

  await check("plan rejects an existing destination with target.exists and clear copy", async function () {
    const convert = makeConvert(makeFs([OUT, TO]), sdkOk());
    expectCode(await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT }), "target.exists");
    assert.strictEqual(errorField("target.exists"), "name", "the name field must carry the message");

    const dir = path.join(__dirname, "..", "locales");
    for (const lang of ["en", "es"]) {
      const copy = JSON.parse(fs.readFileSync(path.join(dir, lang + ".json"), "utf8"))["errors.target.exists"];
      assert.strictEqual(typeof copy, "string", lang + " has no errors.target.exists");
      assert.ok(copy.trim() !== "", lang + " errors.target.exists is empty");
      assert.notStrictEqual(copy, JSON.parse(fs.readFileSync(path.join(dir, lang + ".json"), "utf8"))["errors.name.exists"]);
    }
  });

  await check("run copies, gits and moves the session to the new folder", async function () {
    const fsImpl = makeFs([OUT]);
    const sdk = sdkOk();
    const convert = makeConvert(fsImpl, sdk);
    const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: "C:\\Out" });
    assert.ok(planned.ok, "plan failed: " + JSON.stringify(planned));
    const ran = await convert.run(planned.value);
    assert.ok(ran.ok, "run failed: " + JSON.stringify(ran));
    assert.strictEqual(fsImpl.calls.copyTree.length, 1);
    assert.deepStrictEqual(fsImpl.calls.copyTree[0], [FROM, TO]);
    assert.deepStrictEqual(sdk.moves, [{ id: SESSION.id, directory: TO }]);
    assert.strictEqual(ran.value.directory, TO);
  });

  await check("a failed move reports move.failed and keeps the source and the copy", async function () {
    const fsImpl = makeFs([OUT]);
    const sdk = sdkOk();
    sdk.moveSession = async function () {
      return { ok: false, code: "move.failed" };
    };
    const convert = makeConvert(fsImpl, sdk);
    const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT });
    assert.ok(planned.ok, "plan failed: " + JSON.stringify(planned));
    const ran = await convert.run(planned.value);
    expectCode(ran, "move.failed");
    assert.strictEqual(fsImpl.calls.removed, null, "the source or the copy was removed");
  });

  await check("errorField flags only the field the error is about", async function () {
    assert.strictEqual(errorField("name.empty"), "name");
    assert.strictEqual(errorField("name.illegalChars"), "name");
    assert.strictEqual(errorField("target.exists"), "name");
    assert.strictEqual(errorField("path.notAbsolute"), "location");
    assert.strictEqual(errorField("path.notWritable"), "location");
    assert.strictEqual(errorField("move.failed"), null);
    assert.strictEqual(errorField("copy.partial"), null);
    assert.strictEqual(errorField(undefined), null);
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
