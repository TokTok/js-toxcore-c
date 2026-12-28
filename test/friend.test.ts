import assert from "node:assert/strict";
import { test } from "node:test";

import {
  FriendAddError,
  FriendByPublicKeyError,
  FriendCustomPacketError,
  FriendQueryError,
  FriendSendMessageError,
  Tox,
  type MessageType,
} from "../src/index.ts";

const options = { localDiscoveryEnabled: false };

test("a friend added by public key has that key", () => {
  using tox = new Tox(options);
  using other = new Tox(options);
  const friend = tox.friendAddNorequest(other.publicKey);
  assert.deepEqual(friend.publicKey, other.publicKey);
  assert.deepEqual(
    tox.friendList.map((f) => f.number),
    [friend.number]
  );
  assert.equal(tox.friendByPublicKey(other.publicKey).number, friend.number);
});

test("a deleted friend doesn't reach the next friend with its number", () => {
  using tox = new Tox(options);
  using first = new Tox(options);
  using second = new Tox(options);
  const deleted = tox.friendAddNorequest(first.publicKey);
  deleted.delete();
  const friend = tox.friendAddNorequest(second.publicKey);
  assert.equal(friend.number, deleted.number);
  assert.equal(deleted.exists, false);
  assert.equal(friend.exists, true);
  assert.throws(
    () => deleted.name,
    (err) => err instanceof FriendQueryError && err.code === "FRIEND_NOT_FOUND"
  );
});

test("adding ourselves throws OWN_KEY", () => {
  using tox = new Tox(options);
  assert.throws(
    () => tox.friendAdd(tox.address, "hello"),
    (err) => err instanceof FriendAddError && err.code === "OWN_KEY"
  );
});

test("an unknown public key isn't a friend", () => {
  using tox = new Tox(options);
  using other = new Tox(options);
  assert.throws(
    () => tox.friendByPublicKey(other.publicKey),
    (err) => err instanceof FriendByPublicKeyError && err.code === "NOT_FOUND"
  );
});

test("a new friend has no name yet", () => {
  using tox = new Tox(options);
  using other = new Tox(options);
  assert.deepEqual(tox.friendAddNorequest(other.publicKey).name, new Uint8Array());
});

test("empty text and packets throw the C error for empty ones", () => {
  using tox = new Tox(options);
  using other = new Tox(options);
  const friend = tox.friendAddNorequest(other.publicKey);
  assert.throws(
    () => friend.sendMessage("NORMAL", ""),
    (err) => err instanceof FriendSendMessageError && err.code === "EMPTY"
  );
  assert.throws(
    () => friend.sendLossyPacket(new Uint8Array(0)),
    (err) => err instanceof FriendCustomPacketError && err.code === "EMPTY"
  );
  using third = new Tox(options);
  assert.throws(
    () => tox.friendAdd(third.address, ""),
    (err) => err instanceof FriendAddError && err.code === "NO_MESSAGE"
  );
});

test("a string with a NUL in it is no message type", () => {
  using tox = new Tox(options);
  using other = new Tox(options);
  const friend = tox.friendAddNorequest(other.publicKey);
  assert.throws(() => friend.sendMessage("NORMAL\0" as MessageType, "hi"), RangeError);
});
