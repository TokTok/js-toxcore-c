import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";

import addon from "#addon";

import { FileKind, Friend, Tox } from "../src/index.ts";
import { PassKey } from "../src/toxencryptsave.ts";
import { ToxAV } from "../src/toxav.ts";

/** Deterministic PRNG returning values in [0, 1) (Park-Miller LCG). */
function* random(): Generator<number, never> {
  for (let state = 1; ;) {
    state = (state * 48271) % 2147483647;
    yield state / 2147483647;
  }
}

test("no argument crashes the addon", () => {
  const detached = new Uint8Array(32);
  structuredClone(detached, { transfer: [detached.buffer] });
  using key = PassKey.derive("passphrase");
  const numbers = random();
  const pick = <T>(from: readonly T[]): T => from[Math.floor(numbers.next().value * from.length)]!;
  let calls = 0;

  for (const [name, call] of Object.entries<unknown>(addon)) {
    if (typeof call !== "function") {
      continue;
    }
    // Some fuzzed calls can mutate or destroy state. Allocate fresh handles for each function.
    using tox = new Tox({ udpEnabled: false, experimentalDisableDns: true });
    using av = new ToxAV(tox);
    const friend = tox.friendAddNorequest(new Uint8Array(32).fill(8));
    const conference = tox.conferenceNew();
    const group = tox.groupNew("PRIVATE", "group", "name");
    const values: unknown[] = [
      undefined,
      null,
      true,
      0,
      -1,
      1.5,
      NaN,
      65536,
      2 ** 32,
      0n,
      -1n,
      2n ** 64n,
      "",
      "a",
      "\0",
      "NORMAL",
      Symbol(),
      {},
      [],
      () => 1,
      new Uint8Array(0),
      new Uint8Array(32),
      new Uint8Array(38),
      new Int16Array(8),
      new Float64Array(4),
      new ArrayBuffer(8),
      detached,
      FileKind,
      Object.create(Friend.prototype),
      Object.create(tox),
      new Proxy(friend, {}),
      key,
    ];
    const good = [tox, av, friend, conference, conference.peer(0), group, group.selfPeer];
    for (let i = 0; i < 200; ++i) {
      const args = Array.from({ length: Math.floor(numbers.next().value * 7) }, () => pick(values));
      if (i % 2 === 0) {
        args[0] = pick(good);
      }
      try {
        if (name === "tox_new") {
          // This one would never be disposed, and later tests need the ports.
          args[1] = { ...(args[1] as object), udpEnabled: false };
        }
        (call as (...args: unknown[]) => unknown)(...args);
      } catch (err) {
        assert.ok(err instanceof Error, `${name} threw ${String(err)}`);
      }
      ++calls;
    }
  }
  assert.ok(calls > 20_000);
});

test("TypeScript only uses what the addon has", async () => {
  const src = new URL("../src/", import.meta.url);
  for (const file of await readdir(src)) {
    const code = file.endsWith(".ts") ? await readFile(new URL(file, src), "utf8") : "";
    for (const [, name] of code.matchAll(/\baddon\.(\w+)/g)) {
      assert.ok(name! in addon, `${file} uses addon.${name}`);
    }
  }
});

test("a key of the wrong size throws before toxcore reads it", () => {
  using tox = new Tox({ udpEnabled: false });
  for (const size of [0, 31, 33]) {
    const key = new Uint8Array(size);
    assert.throws(() => tox.friendByPublicKey(key), RangeError);
    assert.throws(() => tox.friendAdd(key, "hi"), RangeError);
    assert.throws(() => tox.bootstrap("127.0.0.1", 33445, key), RangeError);
    assert.throws(() => PassKey.deriveWithSalt("passphrase", key), RangeError);
  }
});

test("a handle with the wrong parts throws", () => {
  using tox = new Tox({ udpEnabled: false });
  const friend = tox.friendAddNorequest(new Uint8Array(32).fill(8));
  const parts: unknown[][] = [
    [{}, friend.number, friend.publicKey],
    [tox, String(friend.number), friend.publicKey],
    [tox, friend.number, [...friend.publicKey]],
  ];
  for (const [parent, number, key] of parts) {
    const wrong = new Friend(parent as Tox, number as number, key as Uint8Array);
    assert.throws(() => wrong.name, Error);
  }
});
