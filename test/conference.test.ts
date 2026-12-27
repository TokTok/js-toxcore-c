import assert from "node:assert/strict";
import { test } from "node:test";

import { ConferenceInviteError, ConferenceTitleError, Tox, type Conference } from "../src/index.ts";
import { befriend, options, run } from "./util.ts";

const text = new TextEncoder();

test("a new conference has its id, title and us as its peer", () => {
  using tox = new Tox(options);
  const conference = tox.conferenceNew();
  assert.deepEqual(
    tox.conferenceChatlist.map((c) => c.number),
    [conference.number]
  );
  assert.equal(tox.conferenceById(conference.id).number, conference.number);
  assert.equal(conference.type, "TEXT");
  conference.setTitle("chat");
  assert.deepEqual(conference.title, text.encode("chat"));
  assert.equal(conference.peerCount, 1);
  const self = conference.peer(0);
  assert.equal(self.isOurs, true);
  assert.deepEqual(self.publicKey, tox.publicKey);
});

test("a deleted conference doesn't reach the next one with its number", () => {
  using tox = new Tox(options);
  const deleted = tox.conferenceNew();
  deleted.delete();
  const conference = tox.conferenceNew();
  assert.equal(conference.number, deleted.number);
  assert.equal(deleted.exists, false);
  assert.throws(
    () => deleted.title,
    (err) => err instanceof ConferenceTitleError && err.code === "CONFERENCE_NOT_FOUND"
  );
});

test("we can't invite a friend of another Tox", () => {
  using tox = new Tox(options);
  using other = new Tox(options);
  using stranger = new Tox(options);
  const friendOfOther = other.friendAddNorequest(stranger.publicKey);
  assert.throws(
    () => tox.conferenceNew().invite(friendOfOther),
    (err) => err instanceof ConferenceInviteError && err.code === "FAIL_SEND"
  );
});

test("a conference message arrives with the sender's key", async () => {
  using alice = new Tox(options);
  using bob = new Tox(options);
  const [bobOfAlice] = await befriend(alice, bob);

  const conference = alice.conferenceNew();
  conference.invite(bobOfAlice);
  let joined: Conference | undefined;
  await run([alice, bob], (tox, event) => {
    if (tox === bob && event.type === "CONFERENCE_INVITE") {
      assert.deepEqual(event.friend.publicKey, alice.publicKey);
      joined = bob.conferenceJoin(event.friend, event.cookie);
    }
    return tox === bob && event.type === "CONFERENCE_CONNECTED";
  });
  assert.deepEqual(joined?.id, conference.id);

  conference.sendMessage("NORMAL", "hello");
  await run([alice, bob], (tox, event) => {
    if (tox === bob && event.type === "CONFERENCE_MESSAGE") {
      assert.deepEqual(event.peer.publicKey, alice.publicKey);
      assert.deepEqual(event.conference.id, conference.id);
      assert.deepEqual(event.message, text.encode("hello"));
      return true;
    }
  });
});

const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

/** Set up a 3-peer conference and wait until every peer knows all names. */
async function threeInConference(alice: Tox, bob: Tox, carol: Tox): Promise<Conference[]> {
  const names = new Map([alice, bob, carol].map((tox) => [tox, new Set<string>()]));
  [alice, bob, carol].forEach((tox, i) => tox.setName(["Alice", "Bob", "Carol"][i]!));
  const friends = [(await befriend(alice, bob))[0], (await befriend(alice, carol, [bob]))[0]];
  const conferences = [alice.conferenceNew()];
  conferences[0]!.setTitle("chat");
  for (const [i, friend] of friends.entries()) {
    let title: Uint8Array | undefined;
    conferences[0]!.invite(friend);
    await run([alice, bob, carol], (tox, event) => {
      if (event.type === "CONFERENCE_INVITE") {
        conferences.push(tox.conferenceJoin(event.friend, event.cookie));
      } else if (event.type === "CONFERENCE_PEER_NAME") {
        names.get(tox)?.add(decode(event.name));
      } else if (event.type === "CONFERENCE_TITLE") {
        // Toxcore doesn't know who set the title when we join.
        assert.equal(event.peer.exists, false);
        title = event.title;
      }
      const joined = [alice, bob, carol].slice(0, i + 2);
      return title !== undefined && joined.every((t) => names.get(t)!.size >= i + 1);
    });
    assert.deepEqual(title, text.encode("chat"));
  }
  assert.ok(names.get(carol)?.has("Alice") && names.get(carol)?.has("Bob"));
  return conferences;
}

test("we get the title and everyone's name when we join a conference", async () => {
  using alice = new Tox(options);
  using bob = new Tox(options);
  using carol = new Tox(options);
  await threeInConference(alice, bob, carol);
});

test("conference messages have the right sender when someone leaves", async () => {
  using alice = new Tox(options);
  using bob = new Tox(options);
  using carol = new Tox(options);
  const [, bobs, carols] = await threeInConference(alice, bob, carol);

  // Alice receives all of these events in one iteration. Carol then reuses the
  // peer number previously assigned to Bob.
  bobs?.sendMessage("NORMAL", "bye");
  bobs?.delete();
  bob.iterate();
  carols?.sendMessage("NORMAL", "oh no");
  carol.iterate();
  const senders = new Map<string, Uint8Array | undefined>();
  await run([alice, bob, carol], (tox, event) => {
    if (tox === alice && event.type === "CONFERENCE_MESSAGE") {
      senders.set(decode(event.message), event.peer.publicKey);
    }
    return senders.size === 2;
  });
  assert.deepEqual(senders.get("bye"), bob.publicKey);
  assert.deepEqual(senders.get("oh no"), carol.publicKey);
});
