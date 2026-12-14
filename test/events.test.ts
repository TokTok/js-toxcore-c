import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout } from "node:timers/promises";

import {
  Tox,
  type FriendConnectionStatusEvent,
  type FriendMessageEvent,
  type FriendRequestEvent,
  type ToxEvent,
} from "../src/index.ts";
import { befriend, run } from "./util.ts";

const options = { localDiscoveryEnabled: false, ipv6Enabled: false };
const text = new TextEncoder();

/** Iterate all the Toxes until one of `tox`'s events matches. */
async function waitFor<T extends ToxEvent>(
  toxes: Tox[],
  tox: Tox,
  matches: (event: ToxEvent) => event is T
): Promise<T> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    for (const t of toxes) {
      const found = t.iterate().find((event) => t === tox && matches(event));
      if (found !== undefined) {
        return found as T;
      }
    }
    await setTimeout(Math.min(...toxes.map((t) => t.iterationInterval)));
  }
  throw new Error("timed out");
}

test("a friend request and a message arrive with the sender's key", async () => {
  using alice = new Tox(options);
  using bob = new Tox(options);
  const toxes = [alice, bob];
  bob.bootstrap("127.0.0.1", alice.udpPort, alice.dhtId);

  bob.friendAdd(alice.address, "hello alice");
  const request = await waitFor(
    toxes,
    alice,
    (e): e is FriendRequestEvent => e.type === "FRIEND_REQUEST"
  );
  assert.deepEqual(request.publicKey, bob.publicKey);
  assert.deepEqual(request.message, text.encode("hello alice"));

  alice.friendAddNorequest(request.publicKey);
  await waitFor(
    toxes,
    bob,
    (e): e is FriendConnectionStatusEvent =>
      e.type === "FRIEND_CONNECTION_STATUS" && e.connectionStatus !== "NONE"
  );

  bob.friendByPublicKey(alice.publicKey).sendMessage("hi");
  const message = await waitFor(
    toxes,
    alice,
    (e): e is FriendMessageEvent => e.type === "FRIEND_MESSAGE"
  );
  assert.deepEqual(message.friend.publicKey, bob.publicKey);
  assert.equal(message.messageType, "NORMAL");
  assert.deepEqual(message.message, text.encode("hi"));
});

test("events() ends when the Tox is disposed", async () => {
  const tox = new Tox(options);
  const events = tox.events();
  setImmediate(() => tox[Symbol.dispose]());
  for await (const _ of events) {
    // Nothing happens before the dispose.
  }
});

test("a lossless packet arrives", async () => {
  using alice = new Tox(options);
  using bob = new Tox(options);
  const [bobOfAlice] = await befriend(alice, bob);
  const packet = new Uint8Array([160, 1, 2, 3]);
  bobOfAlice.sendLosslessPacket(packet);
  await run([alice, bob], (tox, event) => {
    if (tox === bob && event.type === "FRIEND_LOSSLESS_PACKET") {
      assert.deepEqual(event.friend.publicKey, alice.publicKey);
      assert.deepEqual(event.data, packet);
      return true;
    }
  });
});

test("disposing the Tox while handling an event of events() ends them", async () => {
  using alice = new Tox(options);
  const bob = new Tox(options);
  const [toBob] = await befriend(alice, bob);
  toBob.sendMessage("hi");
  const iterate = setInterval(() => alice.iterate(), 50);
  try {
    for await (const event of bob.events()) {
      if (event.type === "FRIEND_MESSAGE") {
        bob[Symbol.dispose]();
      }
    }
  } finally {
    clearInterval(iterate);
  }
});
