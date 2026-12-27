import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

import {
  ADDRESS_SIZE,
  GetPortError,
  MAX_NAME_LENGTH,
  NewError,
  PUBLIC_KEY_SIZE,
  SetInfoError,
  Tox,
} from "../src/index.ts";

test("the address starts with the public key", () => {
  using tox = new Tox();
  assert.equal(tox.publicKey.length, PUBLIC_KEY_SIZE);
  assert.equal(tox.address.length, ADDRESS_SIZE);
  assert.deepEqual(tox.address.subarray(0, PUBLIC_KEY_SIZE), tox.publicKey);
});

test("a disposed Tox throws instead of crashing", () => {
  const tox = new Tox();
  tox[Symbol.dispose]();
  assert.throws(() => tox.address, { code: "ERR_USE_AFTER_CLOSE" });
});

test("disposing twice is fine", () => {
  const tox = new Tox();
  tox[Symbol.dispose]();
  tox[Symbol.dispose]();
});

test("savedata makes the same Tox again", () => {
  using first = new Tox();
  using second = new Tox({ savedataType: "TOX_SAVE", savedataData: first.savedata });
  assert.deepEqual(second.publicKey, first.publicKey);
});

test("a getter in the options can free the savedata", () => {
  using first = new Tox();
  const { savedata } = first;
  const buffer = new ArrayBuffer(savedata.length, { maxByteLength: savedata.length });
  new Uint8Array(buffer).set(savedata);
  using second = new Tox({
    savedataType: "TOX_SAVE",
    savedataData: new Uint8Array(buffer),
    get experimentalDisableDns() {
      buffer.resize(0);
      return true;
    },
  });
  assert.deepEqual(second.publicKey, first.publicKey);
});

test("bad savedata throws a NewError", () => {
  assert.throws(
    () => new Tox({ savedataType: "TOX_SAVE", savedataData: new Uint8Array([1, 2, 3]) }),
    (err) => err instanceof NewError && err.code === "LOAD_BAD_FORMAT"
  );
});

test("without UDP there's no UDP port", () => {
  using tox = new Tox({ udpEnabled: false });
  assert.throws(
    () => tox.udpPort,
    (err) =>
      err instanceof GetPortError &&
      err.code === "NOT_BOUND" &&
      err.operation === "tox_self_get_udp_port"
  );
});

test("the name is what we set it to", () => {
  using tox = new Tox();
  tox.setName("alice");
  assert.deepEqual(tox.name, new TextEncoder().encode("alice"));
  tox.setName(new Uint8Array(MAX_NAME_LENGTH));
  assert.throws(
    () => tox.setName(new Uint8Array(MAX_NAME_LENGTH + 1)),
    (err) => err instanceof SetInfoError && err.code === "TOO_LONG"
  );
});

test("the nospam is part of the address", () => {
  using tox = new Tox();
  tox.setNospam(0x12345678);
  assert.equal(tox.nospam, 0x12345678);
  assert.deepEqual(tox.address.subarray(32, 36), new Uint8Array([0x12, 0x34, 0x56, 0x78]));
});

test("the status is what we set it to", () => {
  using tox = new Tox();
  tox.setStatus("AWAY");
  assert.equal(tox.status, "AWAY");
});

test(
  "the log callback gets messages after the call that logged them, so it can use the Tox",
  { timeout: 10_000 },
  async () => {
    // A savedata with a part of an unknown type, which toxcore logs as an error.
    const savedata = Uint8Array.of(
      ...[0, 0, 0, 0, 0x1f, 0x1b, 0xed, 0x15],
      ...[0, 0, 0, 0, 100, 0, 0xce, 0x01],
      ...[0, 0, 0, 0, 0xff, 0, 0xce, 0x01]
    );
    const { promise, resolve } = Promise.withResolvers<[string, number, string, string]>();
    using tox = new Tox({
      savedataType: "TOX_SAVE",
      savedataData: savedata,
      logCallback: (level, file, line, func, message) => {
        if (level === "ERROR") {
          resolve([file, line, func, `${message} (${tox.address.length})`]);
        }
      },
    });
    const [file, line, func, message] = await promise;
    assert.match(message, /unrecognized part.*\(38\)$/);
    assert.match(file, /tox\.c$/);
    assert.ok(line > 0);
    assert.ok(func.length > 0);
  }
);

test("a log callback that isn't a function throws", () => {
  assert.throws(() => new Tox({ logCallback: null as never }), TypeError);
});

test("a host with a NUL in it throws instead of being cut short", () => {
  using tox = new Tox();
  assert.throws(() => tox.bootstrap("127.0.0.1\0x", 33445, tox.dhtId), RangeError);
});

test("Node exits with a Tox that has a log callback and isn't disposed", () => {
  const index = new URL("../src/index.ts", import.meta.url).href;
  const child = spawnSync(
    process.execPath,
    [
      "--conditions=source",
      "--input-type=module",
      "-e",
      `const { Tox } = await import("${index}");
      globalThis.tox = new Tox({ logCallback() {} });`,
    ],
    { timeout: 20_000 }
  );
  assert.equal(child.signal, null);
  assert.equal(child.status, 0);
});
