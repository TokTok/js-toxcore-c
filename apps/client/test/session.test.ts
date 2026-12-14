import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";

import { MAX_MESSAGE_LENGTH, Tox, type ToxEvent, type ToxOptions } from "js-toxcore-c";

import { LocalSession, title, type Platform } from "../src/session.ts";
import { Store } from "../src/store.ts";
import { byteLength, splitMessage } from "../src/text.ts";
import { parseToxId } from "../src/toxId.ts";
import { FakePlatform, MemoryStorage, until } from "./util.ts";

const options = { localDiscoveryEnabled: false, ipv6Enabled: false };

/** Start a session on this machine only. */
function start(
  store: Store,
  open: (tox: Tox) => void = () => {},
  platform: Platform = new FakePlatform()
): LocalSession {
  return new LocalSession(
    store,
    (settings) => {
      const tox = new Tox({ ...settings, ...options });
      open(tox);
      return tox;
    },
    platform
  );
}

test("the profile keeps the Tox ID", () => {
  const store = new Store(new MemoryStorage());
  let address: string;
  {
    using session = start(store);
    address = session.snapshot().address;
  }
  using session = start(store);
  assert.equal(session.snapshot().address, address);
});

test("a message waits for the friend request, then arrives", async () => {
  let aliceTox: Tox | undefined;
  const alicePlatform = new FakePlatform();
  using alice = start(new Store(new MemoryStorage()), (tox) => (aliceTox = tox), alicePlatform);
  using bob = start(new Store(new MemoryStorage()), (tox) =>
    tox.bootstrap("127.0.0.1", aliceTox!.udpPort, aliceTox!.dhtId)
  );

  bob.addFriend(parseToxId(alice.snapshot().address)!, "hi, it's bob");
  const aliceKey = alice.snapshot().address.slice(0, 64);
  bob.chat(aliceKey)!.send("are you there?");

  const { requests } = await until(alice, (s) => s.requests.length === 1);
  assert.equal(requests[0]!.message, "hi, it's bob");
  alice.accept(requests[0]!.publicKey);
  assert.deepEqual(alice.snapshot().requests, []);

  const chat = alice.chat(requests[0]!.publicKey)!;
  const { messages } = await until(chat, (s) => s.messages.length === 1);
  assert.equal(messages[0]!.text, "are you there?");
  assert.equal(alice.snapshot().contacts[0]!.unread, 1);
  assert.deepEqual(alicePlatform.notifications, ["are you there?"]);

  const bobChat = bob.chat(aliceKey)!;
  await until(bobChat, (s) => s.messages[0]?.delivered === true);
  chat.open();
  assert.equal(alice.snapshot().contacts[0]!.unread, 0);
});

test("a file goes once accepted, and goes on after the sender restarts", async () => {
  let aliceTox: Tox | undefined;
  const alicePlatform = new FakePlatform();
  using alice = start(new Store(new MemoryStorage()), (tox) => (aliceTox = tox), alicePlatform);
  const bobPlatform = new FakePlatform();
  const bobStore = new Store(new MemoryStorage());
  const bootstrap = (tox: Tox) => tox.bootstrap("127.0.0.1", aliceTox!.udpPort, aliceTox!.dhtId);
  let bob = start(bobStore, bootstrap, bobPlatform);
  try {
    bob.addFriend(parseToxId(alice.snapshot().address)!, "hi");
    const { requests } = await until(alice, (s) => s.requests.length === 1);
    alice.accept(requests[0]!.publicKey);
    const bobKey = requests[0]!.publicKey;
    const aliceKey = alice.snapshot().address.slice(0, 64);
    await until(bob, (s) => s.contacts[0]?.connection !== "NONE");

    const content = new Uint8Array(300_000).map((_, i) => (i * 7) % 251);
    const source = `${bobPlatform.dir}/picture.png`;
    writeFileSync(source, content);
    bob.chat(aliceKey)!.sendFiles([{ uri: source, name: "picture.png", size: content.length }]);

    const chat = alice.chat(bobKey)!;
    const offered = await until(chat, (s) => s.messages[0]?.file?.state === "offered");
    const id = offered.messages[0]!.id;
    assert.equal(offered.messages[0]!.text, "picture.png");
    assert.deepEqual(alicePlatform.notifications, ["📎 picture.png"]);
    chat.answer(id, true);
    await until(chat, (s) => (s.messages[0]?.file?.done ?? 0) > 0);

    // The file stops with the sender and goes on when they're back.
    bob[Symbol.dispose]();
    await until(chat, (s) => s.messages[0]?.file?.state === "paused");
    bob = start(bobStore, bootstrap, bobPlatform);
    const { messages } = await until(chat, (s) => s.messages[0]?.file?.state === "done");
    assert.equal(messages.length, 1);
    assert.deepEqual(new Uint8Array(readFileSync(messages[0]!.file!.path!)), content);
    await until(bob.chat(aliceKey)!, (s) => s.messages[0]?.file?.state === "done");
  } finally {
    bob[Symbol.dispose]();
  }
});

test("a call rings, is answered, and leaves a note in both chats when it ends", async () => {
  let aliceTox: Tox | undefined;
  const alicePlatform = new FakePlatform();
  using alice = start(new Store(new MemoryStorage()), (tox) => (aliceTox = tox), alicePlatform);
  using bob = start(new Store(new MemoryStorage()), (tox) =>
    tox.bootstrap("127.0.0.1", aliceTox!.udpPort, aliceTox!.dhtId)
  );
  bob.addFriend(parseToxId(alice.snapshot().address)!, "hi");
  const { requests } = await until(alice, (s) => s.requests.length === 1);
  alice.accept(requests[0]!.publicKey);
  const aliceKey = alice.snapshot().address.slice(0, 64);
  await until(bob, (s) => s.contacts[0]?.connection !== "NONE");

  bob.placeCall(aliceKey, false);
  const ringing = await until(alice, (s) => s.call?.phase === "ringing");
  assert.equal(ringing.call!.key, requests[0]!.publicKey);
  assert.ok(alicePlatform.notifications.some((n) => n.startsWith("📞")));
  alice.answerCall(false);
  await until(bob, (s) => s.call?.phase === "active");
  await until(alice, (s) => s.call?.phase === "active");

  bob.hangUp();
  await until(alice, (s) => s.call === null);
  const note = (key: string, session: LocalSession) =>
    session.chat(key)!.snapshot().messages.at(-1)?.call?.outcome;
  assert.equal(note(requests[0]!.publicKey, alice), "answered");
  assert.equal(note(aliceKey, bob), "answered");
});

test("a friend's avatar arrives, and stays after a restart", async () => {
  let aliceTox: Tox | undefined;
  const aliceStore = new Store(new MemoryStorage());
  const alicePlatform = new FakePlatform();
  let alice = start(aliceStore, (tox) => (aliceTox = tox), alicePlatform);
  using bob = start(new Store(new MemoryStorage()), (tox) =>
    tox.bootstrap("127.0.0.1", aliceTox!.udpPort, aliceTox!.dhtId)
  );
  try {
    const png = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 1, 2, 3);
    bob.setAvatar(png);
    bob.addFriend(parseToxId(alice.snapshot().address)!, "hi");
    const { requests } = await until(alice, (s) => s.requests.length === 1);
    alice.accept(requests[0]!.publicKey);
    const { contacts } = await until(alice, (s) => s.contacts[0]?.avatar !== undefined);
    assert.deepEqual(new Uint8Array(readFileSync(contacts[0]!.avatar!)), png);

    alice[Symbol.dispose]();
    alice = start(aliceStore, () => {}, alicePlatform);
    assert.equal(alice.snapshot().contacts[0]!.avatar, contacts[0]!.avatar);
  } finally {
    alice[Symbol.dispose]();
  }
});

async function waitFor(check: () => boolean): Promise<void> {
  const deadline = Date.now() + 60_000;
  while (!check()) {
    if (Date.now() > deadline) {
      throw new Error("timed out");
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 50));
  }
}

test("an invite joins a group, messages go both ways, and a restart joins it again", async () => {
  let aliceTox: Tox | undefined;
  const store = new Store(new MemoryStorage());
  let alice = start(store, (tox) => (aliceTox = tox));
  using carol = new Tox(options);
  carol.setName("carol");
  carol.bootstrap("127.0.0.1", aliceTox!.udpPort, aliceTox!.dhtId);
  const events: ToxEvent[] = [];
  const timer = setInterval(() => events.push(...carol.iterate()), 50);
  try {
    carol.friendAdd(parseToxId(alice.snapshot().address)!, "hi");
    const { requests } = await until(alice, (s) => s.requests.length === 1);
    alice.accept(requests[0]!.publicKey);
    await waitFor(() =>
      events.some((e) => e.type === "FRIEND_CONNECTION_STATUS" && e.connectionStatus !== "NONE")
    );

    const group = carol.groupNew("PRIVATE", "club", "carol");
    group.inviteFriend(carol.friends()[0]!);
    const { invites } = await until(alice, (s) => s.invites.length === 1);
    assert.equal(invites[0]!.groupName, "club");
    alice.join(invites[0]!);
    assert.deepEqual(alice.snapshot().invites, []);
    const { groups } = await until(alice, (s) => s.groups[0]?.joined === true);
    const chat = alice.groupChat(groups[0]!.chatId)!;

    chat.send("hello club");
    await waitFor(() => events.some((e) => e.type === "GROUP_MESSAGE"));
    group.sendMessage("hi alice");
    const { messages } = await until(chat, (s) => s.messages.some((m) => !m.outgoing));
    assert.equal(messages.find((m) => !m.outgoing)!.author, "carol");
    assert.ok(messages.find((m) => m.outgoing)!.delivered);
    assert.deepEqual(
      alice.snapshot().groups[0]!.peers.map((p) => p.name),
      ["carol"]
    );

    const alicePeer = events.flatMap((e) => (e.type === "GROUP_PEER_JOIN" ? [e.peer] : []))[0]!;
    alicePeer.sendPrivateMessage("just you");
    const privately = await until(chat, (s) => s.messages.some((m) => m.private === true));
    assert.equal(privately.messages.find((m) => m.private)!.text, "just you");

    alice.setGroupName(groups[0]!.chatId, "al");
    await waitFor(() =>
      events.some((e) => e.type === "GROUP_PEER_NAME" && new TextDecoder().decode(e.name) === "al")
    );
    assert.equal(alice.snapshot().groups[0]!.selfName, "al");

    alice[Symbol.dispose]();
    alice = start(store, (tox) => tox.bootstrap("127.0.0.1", carol.udpPort, carol.dhtId));
    assert.equal(alice.snapshot().groups[0]?.joined, false);
    await until(alice, (s) => s.groups[0]?.joined === true);
  } finally {
    clearInterval(timer);
    alice[Symbol.dispose]();
  }
});

test("our status and a nickname stay after a restart, and the nickname goes with the friend", () => {
  const store = new Store(new MemoryStorage());
  using other = new Tox(options);
  {
    using session = start(store);
    session.addFriend(other.address, "hi");
    session.setStatus("AWAY");
    session.setNickname(session.snapshot().contacts[0]!.publicKey, "Bob");
    session.setHideAfterZero(session.snapshot().contacts[0]!.publicKey, true);
  }
  using session = start(store);
  const contact = session.snapshot().contacts[0]!;
  assert.equal(session.snapshot().status, "AWAY");
  assert.equal(title(contact), "Bob");
  assert.equal(contact.hideAfterZero, true);
  session.remove(contact.publicKey);
  assert.equal(store.nickname(contact.publicKey), "");
  assert.equal(store.hideAfterZero(contact.publicKey), false);
});

test("a friend set to hide text after a zero byte notifies with its size only", async () => {
  let aliceTox: Tox | undefined;
  const alicePlatform = new FakePlatform();
  using alice = start(new Store(new MemoryStorage()), (tox) => (aliceTox = tox), alicePlatform);
  using bob = start(new Store(new MemoryStorage()), (tox) =>
    tox.bootstrap("127.0.0.1", aliceTox!.udpPort, aliceTox!.dhtId)
  );
  bob.addFriend(parseToxId(alice.snapshot().address)!, "hi");
  const { requests } = await until(alice, (s) => s.requests.length === 1);
  alice.accept(requests[0]!.publicKey);
  alice.setHideAfterZero(requests[0]!.publicKey, true);
  bob.chat(alice.snapshot().address.slice(0, 64))!.send("hi\0secret");
  await until(alice.chat(requests[0]!.publicKey)!, (s) => s.messages.length === 1);
  assert.deepEqual(alicePlatform.notifications, ["hi\\0[6 bytes]"]);
});

test("new settings reconnect the same profile with its friends", () => {
  const opened: ToxOptions[] = [];
  using session = new LocalSession(
    new Store(new MemoryStorage()),
    (settings) => {
      opened.push(settings);
      return new Tox({ ...settings, ...options });
    },
    new FakePlatform()
  );
  using other = new Tox(options);
  session.addFriend(other.address, "hi");
  const { address, settings } = session.snapshot();
  session.setSettings({ ...settings, udp: false });
  assert.equal(session.snapshot().address, address);
  assert.equal(session.snapshot().settings.udp, false);
  assert.deepEqual(
    opened.map((o) => o.udpEnabled),
    [true, false]
  );
  assert.equal(session.snapshot().contacts.length, 1);
  assert.ok(session.chat(session.snapshot().contacts[0]!.publicKey) !== undefined);
});

test("long messages go in parts that toxcore takes", () => {
  const words = Array.from({ length: 400 }, (_, i) => `wörd${i}`).join(" ");
  const parts = splitMessage(words, MAX_MESSAGE_LENGTH);
  assert.ok(parts.length > 1);
  for (const part of parts) {
    assert.ok(byteLength(part) <= MAX_MESSAGE_LENGTH);
  }
  assert.equal(parts.join(" "), words);
});

test("a long word is cut between characters", () => {
  const parts = splitMessage("ö".repeat(5), 3);
  assert.deepEqual(parts, ["ö", "ö", "ö", "ö", "ö"]);
});

test("Tox IDs can have tox: in front", () => {
  using tox = new Tox(options);
  const hex = Buffer.from(tox.address).toString("hex");
  assert.deepEqual(parseToxId(`tox:${hex.toUpperCase()}`), tox.address);
  assert.deepEqual(parseToxId(` ${hex} `), tox.address);
  assert.equal(parseToxId(hex.slice(2)), undefined);
  assert.equal(parseToxId(`${hex.slice(2)}zz`), undefined);
});
