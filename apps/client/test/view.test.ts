// Run the view test cases from `view.json` and `view_random.json` against
// linked profiles. Every client runs this suite to render chats consistently.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { Tox } from "js-toxcore-c";
import {
  accountGraph,
  encodeEvent,
  fromHex,
  hex,
  idOf,
  publicKey,
  type Content,
} from "js-toxcore-c/sync";

import { LinkedSession } from "../src/linked.ts";
import type { Message } from "../src/session.ts";
import { Store } from "../src/store.ts";
import { FakePlatform, MemoryStorage } from "./util.ts";

interface ViewCase {
  readonly name: string;
  readonly chat: { readonly friend?: string; readonly group?: string };
  readonly events: readonly { readonly bytes: string }[];
  readonly view: readonly unknown[];
}

/** Format a Tox address with zero nospam. */
function address(key: Uint8Array): string {
  const bytes = new Uint8Array(38);
  bytes.set(key);
  for (let i = 0; i < 36; i++) {
    bytes[36 + (i % 2)]! ^= bytes[i]!;
  }
  return hex(bytes);
}

/** Format a message with sorted keys to match view test cases. */
function entry(m: Message, receipts: boolean): Record<string, unknown> {
  const state = !m.outgoing
    ? "received"
    : m.failed !== undefined
      ? "failed"
      : m.delivered
        ? receipts
          ? "delivered"
          : "sent"
        : m.sent === true
          ? "sent"
          : "pending";
  return {
    kind: m.file === undefined ? "text" : "file",
    mine: m.outgoing,
    ...(m.failed ? { reason: m.failed } : {}),
    state,
    text: m.text,
  };
}

/** Get the view of the case's chat on a profile linked to the account. */
function view(me: Uint8Array, c: ViewCase): Record<string, unknown>[] {
  const storage = new MemoryStorage();
  const store = new Store(storage);
  const account = publicKey(me);
  // Ensure the profile creates the target chat.
  const has: Content =
    c.chat.friend !== undefined
      ? {
          type: "wantFriend",
          pk: publicKey(fromHex(c.chat.friend)!),
          requestMessage: null,
          nospam: null,
        }
      : {
          type: "fact",
          subject: { type: "chat", chat: { kind: "group", id: c.chat.group! } },
          value: { type: "joined", joined: true },
        };
  const first = encodeEvent({
    graph: accountGraph(account),
    author: account,
    parents: [],
    rank: 0,
    time: 0,
    content: has,
  });
  for (const bytes of [first, ...c.events.map((e) => fromHex(e.bytes)!)]) {
    store.addEvent(idOf(bytes), bytes);
  }
  // Leave the home offline so the profile renders only stored events.
  store.saveLink({ home: address(me), code: "00112233445566778899aabbccddeeff", since: 0 });
  using session = new LinkedSession(
    store,
    (options) => new Tox({ ...options, localDiscoveryEnabled: false }),
    new FakePlatform()
  );
  const chat =
    c.chat.friend !== undefined
      ? session.chat(c.chat.friend.toUpperCase())
      : session.groupChat(c.chat.group!.toUpperCase());
  assert.ok(chat !== undefined, `${c.name}: no chat`);
  return chat.snapshot().messages.map((m) => entry(m, chat.receipts));
}

function check(file: string): void {
  const json = JSON.parse(
    readFileSync(`${import.meta.dirname}/../../../test/sync/conformance/${file}`, "utf8")
  ) as {
    keys: { me: string };
    views: ViewCase[];
  };
  const me = fromHex(json.keys.me)!;
  const failures = json.views.flatMap((c) => {
    const expected = JSON.stringify(c.view);
    const actual = JSON.stringify(view(me, c));
    return expected === actual ? [] : [`${c.name}\n  expected ${expected}\n  actual   ${actual}`];
  });
  assert.deepEqual(failures, []);
}

test("views", () => check("view.json"));

test("random views", () => check("view_random.json"));
