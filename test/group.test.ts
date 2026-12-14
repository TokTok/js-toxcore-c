import assert from "node:assert/strict";
import { test } from "node:test";

import { GroupStateQueryError, Tox, type Group } from "../src/index.ts";
import { befriend, options, run } from "./util.ts";

const text = new TextEncoder();

test("a new group has its chat id, name and us as founder", () => {
  using tox = new Tox(options);
  const group = tox.groupNew("PRIVATE", "test group", "alice");
  assert.deepEqual(
    tox.groups().map((g) => g.number),
    [group.number]
  );
  assert.equal(tox.groupById(group.chatId).number, group.number);
  assert.deepEqual(group.name, text.encode("test group"));
  assert.deepEqual(group.selfName, text.encode("alice"));
  assert.equal(group.selfRole, "FOUNDER");
  assert.equal(group.privacyState, "PRIVATE");
  assert.deepEqual(group.selfPeer.publicKey, group.selfPublicKey);
});

test("a group we left throws GROUP_NOT_FOUND", () => {
  using tox = new Tox(options);
  const group = tox.groupNew("PRIVATE", "test group", "alice");
  group.leave();
  assert.equal(group.exists, false);
  assert.throws(
    () => group.name,
    (err) => err instanceof GroupStateQueryError && err.code === "GROUP_NOT_FOUND"
  );
});

test("a group message arrives with the sender's key", async () => {
  using alice = new Tox(options);
  using bob = new Tox(options);
  const [bobOfAlice] = await befriend(alice, bob);

  const group = alice.groupNew("PRIVATE", "test group", "alice");
  group.inviteFriend(bobOfAlice);
  let joined: Group | undefined;
  let bobJoined = false;
  let aliceSawBob = false;
  await run([alice, bob], (tox, event) => {
    if (tox === bob && event.type === "GROUP_INVITE") {
      joined = bob.groupInviteAccept(event.friend, event.inviteData, "bob");
    } else if (tox === bob && event.type === "GROUP_SELF_JOIN") {
      bobJoined = true;
    } else if (tox === alice && event.type === "GROUP_PEER_JOIN") {
      assert.ok(joined);
      assert.deepEqual(event.peer.publicKey, joined.selfPublicKey);
      aliceSawBob = true;
    }
    return bobJoined && aliceSawBob;
  });
  assert.deepEqual(joined?.chatId, group.chatId);

  group.sendMessage("hello");
  await run([alice, bob], (tox, event) => {
    if (tox === bob && event.type === "GROUP_MESSAGE") {
      assert.deepEqual(event.peer.publicKey, group.selfPublicKey);
      assert.deepEqual(event.message, text.encode("hello"));
      return true;
    }
  });
});
