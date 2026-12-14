import assert from "node:assert/strict";
import { test } from "node:test";

import { ConferenceInviteError, ConferenceTitleError, Tox, type Conference } from "../src/index.ts";
import { befriend, options, run } from "./util.ts";

const text = new TextEncoder();

test("a new conference has its id, title and us as its peer", () => {
  using tox = new Tox(options);
  const conference = tox.conferenceNew();
  assert.deepEqual(
    tox.conferences().map((c) => c.number),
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

test("inviting another Tox's friend throws FRIEND_NOT_FOUND", () => {
  using tox = new Tox(options);
  using other = new Tox(options);
  using stranger = new Tox(options);
  const friendOfOther = other.friendAddNorequest(stranger.publicKey);
  assert.throws(
    () => tox.conferenceNew().invite(friendOfOther),
    (err) => err instanceof ConferenceInviteError && err.code === "FRIEND_NOT_FOUND"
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

  conference.sendMessage("hello");
  await run([alice, bob], (tox, event) => {
    if (tox === bob && event.type === "CONFERENCE_MESSAGE") {
      assert.deepEqual(event.peer.publicKey, alice.publicKey);
      assert.deepEqual(event.peer.conference.id, conference.id);
      assert.deepEqual(event.message, text.encode("hello"));
      return true;
    }
  });
});
