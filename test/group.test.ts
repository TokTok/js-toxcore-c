import assert from "node:assert/strict";
import { test } from "node:test";

import { GroupStateQueryError, Tox, type Group, type GroupPeer } from "../src/index.ts";
import { befriend, options, run } from "./util.ts";

const text = new TextEncoder();

test("a new group has its chat id, name and us as founder", () => {
  using tox = new Tox(options);
  const group = tox.groupNew("PRIVATE", "test group", "alice");
  assert.deepEqual(
    tox.groupList.map((g) => g.number),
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
  group.leave("");
  assert.equal(group.exists, false);
  assert.throws(
    () => group.name,
    (err) => err instanceof GroupStateQueryError && err.code === "GROUP_NOT_FOUND"
  );
});

/** Bob joins a group that Alice made. Returns both sides of the group. */
async function joinGroup(alice: Tox, bob: Tox): Promise<[Group, Group]> {
  const [bobOfAlice] = await befriend(alice, bob);
  const group = alice.groupNew("PRIVATE", "test group", "alice");
  group.inviteFriend(bobOfAlice);
  let joined: Group | undefined;
  let bobJoined = false;
  let aliceSawBob = false;
  await run([alice, bob], (tox, event) => {
    if (tox === bob && event.type === "GROUP_INVITE") {
      joined = bob.groupInviteAccept(event.friend, event.inviteData, "bob", "");
    } else if (tox === bob && event.type === "GROUP_SELF_JOIN") {
      bobJoined = true;
    } else if (tox === alice && event.type === "GROUP_PEER_JOIN") {
      assert.ok(joined);
      assert.deepEqual(event.peer.publicKey, joined.selfPublicKey);
      aliceSawBob = true;
    }
    return bobJoined && aliceSawBob;
  });
  assert.ok(joined);
  assert.deepEqual(joined.chatId, group.chatId);
  return [group, joined];
}

test("a group message arrives with the sender's key", async () => {
  using alice = new Tox(options);
  using bob = new Tox(options);
  const [group] = await joinGroup(alice, bob);

  group.sendMessage("NORMAL", "hello");
  await run([alice, bob], (tox, event) => {
    if (tox === bob && event.type === "GROUP_MESSAGE") {
      assert.deepEqual(event.peer.publicKey, group.selfPublicKey);
      assert.deepEqual(event.message, text.encode("hello"));
      return true;
    }
  });
});

/** Set up a 3-peer group and return a lookup function for each peer handle. */
async function threeInGroup(alice: Tox, bob: Tox, carol: Tox) {
  const [bobOfAlice] = await befriend(alice, bob, [carol]);
  const [carolOfAlice] = await befriend(alice, carol, [bob]);
  const group = alice.groupNew("PRIVATE", "test group", "alice");
  group.inviteFriend(bobOfAlice);
  group.inviteFriend(carolOfAlice);
  const groups = new Map([[alice, group]]);
  const peers = new Map<Tox, GroupPeer[]>([alice, bob, carol].map((tox) => [tox, []]));
  await run([alice, bob, carol], (tox, event) => {
    if (event.type === "GROUP_INVITE") {
      groups.set(tox, tox.groupInviteAccept(event.friend, event.inviteData, "peer", ""));
    } else if (event.type === "GROUP_PEER_JOIN") {
      peers.get(tox)?.push(event.peer);
    }
    return [...peers.values()].every((seen) => seen.length === 2);
  });
  return (by: Tox, who: Tox): GroupPeer => {
    const key = groups.get(who)?.selfPublicKey;
    const peer = peers.get(by)?.find((p) => key && Buffer.compare(p.publicKey, key) === 0);
    assert.ok(peer);
    return peer;
  };
}

test("a kicked peer still has its key in the exit event", async () => {
  using alice = new Tox(options);
  using bob = new Tox(options);
  using carol = new Tox(options);
  const peer = await threeInGroup(alice, bob, carol);
  const bobKey = peer(carol, bob).publicKey;

  // Toxcore removes Bob from Carol's group before the exit event. The binding
  // still knows his key.
  peer(alice, bob).kick();
  await run([alice, bob, carol], (tox, event) => {
    if (tox === carol && event.type === "GROUP_PEER_EXIT") {
      assert.equal(event.exitType, "KICK");
      assert.deepEqual(event.peer.publicKey, bobKey);
      return true;
    }
  });
});

test("a role event without names still arrives", async () => {
  using alice = new Tox(options);
  using bob = new Tox(options);
  using carol = new Tox(options);
  const peer = await threeInGroup(alice, bob, carol);
  const carolKey = peer(bob, carol).publicKey;

  peer(alice, bob).setRole("MODERATOR");
  let silenced = false;
  await run([alice, bob, carol], (tox, event) => {
    if (event.type !== "GROUP_MODERATION") {
      return;
    }
    if (tox === bob && event.modType === "MODERATOR") {
      peer(bob, carol).setRole("OBSERVER");
    } else if (tox === alice && event.modType === "OBSERVER") {
      assert.deepEqual(event.target.publicKey, carolKey);
      silenced = true;
      peer(alice, bob).setRole("USER");
    } else if (tox === carol && silenced && event.modType === "OBSERVER" && !event.source.exists) {
      // Alice must re-sign the changes made by Bob because toxcore only sends
      // the updated peer list.
      assert.equal(event.target.exists, false);
      return true;
    }
  });
});
