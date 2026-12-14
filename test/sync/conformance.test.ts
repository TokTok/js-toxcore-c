// Runs the shared conformance cases in `conformance`, which
// `tools/update-sync-conformance` copies in. Passing them means that we
// encode, decode and sync the same way as other implementations.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  accountGraph,
  AccountState,
  blobOf,
  chatGraph,
  decodeEvent,
  decodeMessage,
  encodeEvent,
  encodeMessage,
  EventStore,
  Facts,
  Frame,
  friendGraph,
  fromHex,
  headsDigest,
  hex,
  HELLO,
  idOf,
  Kept,
  PairingLink,
  Replica,
  Session,
  type ChatId,
  type Content,
  type Event,
  type EventId,
  type Fact,
  type GraphId,
  type PublicKey,
  type Scope,
  type SessionMessage,
  type Setting,
  type Subject,
  type Value,
} from "../../src/sync.ts";

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
type Obj = { [k: string]: Json };

/** Upper bound on sync session rounds. */
const MAX_ROUNDS = 1000;

// JSON access

function obj(v: Json | undefined): Obj {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? v : {};
}

function items(v: Json | undefined): Json[] {
  return Array.isArray(v) ? v : [];
}

function text(v: Json | undefined): string {
  if (typeof v !== "string") throw new Error(`Not text: ${JSON.stringify(v)}`);
  return v;
}

function num(v: Json | undefined): number {
  if (typeof v !== "number") throw new Error(`Not a number: ${JSON.stringify(v)}`);
  return v;
}

function bytes(v: Json | undefined): Uint8Array {
  const b = fromHex(text(v));
  if (b === null) throw new Error(`Not hex: ${JSON.stringify(v)}`);
  return b;
}

/** Parse a fieldless tag or a one-key object. */
function variant(v: Json | undefined): [string, Json] {
  if (typeof v === "string") return [v, null];
  const entries = Object.entries(obj(v));
  if (entries.length !== 1) throw new Error(`Not a variant: ${JSON.stringify(v)}`);
  return entries[0]!;
}

/** Encode with object keys sorted. */
function canonical(v: unknown): string {
  return JSON.stringify(v, (_, x: unknown) =>
    x !== null && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)))
      : x
  );
}

/** Sort values by their encodings, compared as UTF-8 bytes. */
function sorted(values: Json[]): Json[] {
  return values
    .map((v) => [Buffer.from(canonical(v)), v] as const)
    .sort(([a], [b]) => Buffer.compare(a, b))
    .map(([, v]) => v);
}

const snake = (name: string): string => name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const camel = (name: string): string =>
  name.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

// Convert sync values to and from JSON.

function chatOf(v: Json): ChatId {
  const [kind, id] = variant(v);
  if (kind !== "group" && kind !== "conference")
    throw new Error(`Not a chat: ${JSON.stringify(v)}`);
  return { kind, id: text(id) };
}

const chatJson = (c: ChatId): Json => ({ [c.kind]: c.id });

function subjectOf(v: Json): Subject {
  const [type, x] = variant(v);
  switch (type) {
    case "account":
      return { type };
    case "friend":
      return { type, pk: text(x) as PublicKey };
    case "chat":
      return { type, chat: chatOf(x) };
    case "peer":
      return { type, chat: chatOf(obj(x)["chat"]!), pk: text(obj(x)["pk"]) as PublicKey };
    default:
      throw new Error(`Not a subject: ${JSON.stringify(v)}`);
  }
}

function subjectJson(s: Subject): Json {
  switch (s.type) {
    case "account":
      return "account";
    case "friend":
      return { friend: s.pk };
    case "chat":
      return { chat: chatJson(s.chat) };
    case "peer":
      return { peer: { chat: chatJson(s.chat), pk: s.pk } };
  }
}

/** JSON payload field name per value type. */
const VALUE_FIELDS: Record<Exclude<Value["type"], "unknown">, string> = {
  name: "name",
  statusMessage: "message",
  status: "status",
  connection: "connection",
  typing: "typing",
  topic: "topic",
  role: "role",
  privacy: "privacy",
  peerLimit: "limit",
  password: "password",
  topicLock: "locked",
  voiceState: "state",
  joined: "joined",
  selfName: "name",
  present: "present",
  address: "address",
  call: "state",
  callRelay: "relays",
  selfKey: "pk",
  avatar: "blob",
};

function valueOf(v: Json): Value {
  const [kind, x] = variant(v);
  const type = camel(kind) as Exclude<Value["type"], "unknown">;
  const field = VALUE_FIELDS[type];
  if (field === undefined) throw new Error(`Not a value: ${JSON.stringify(v)}`);
  const payload =
    type === "address"
      ? bytes(x)
      : type === "call"
        ? (([c, r]) => (c === "ringing" ? { type: c, video: obj(r)["video"] } : { type: c }))(
            variant(x)
          )
        : x;
  return { type, [field]: payload } as unknown as Value;
}

function valueJson(v: Value): Json {
  if (v.type === "unknown") return { unknown: v.kind };
  const payload = (v as unknown as Record<string, unknown>)[VALUE_FIELDS[v.type]];
  if (v.type === "address") return { address: hex(v.address) };
  if (v.type === "call") {
    return {
      call: v.state.type === "ringing" ? { ringing: { video: v.state.video } } : v.state.type,
    };
  }
  return { [snake(v.type)]: payload as Json };
}

const factOf = (v: Json): Fact => [subjectOf(items(v)[0]!), valueOf(items(v)[1]!)];
const factJson = ([s, v]: Fact): Json => [subjectJson(s), valueJson(v)];

function scopeOf(v: Json): Scope {
  const [type, g] = variant(v);
  if (type === "account") return { type };
  if (type === "conversation") return { type, graph: text(g) as GraphId };
  throw new Error(`Not a scope: ${JSON.stringify(v)}`);
}

function scopeJson(s: Scope): Json {
  switch (s.type) {
    case "account":
      return "account";
    case "conversation":
      return { conversation: s.graph };
    case "unknown":
      return { unknown: s.tag };
  }
}

function settingOf(v: Json): Setting {
  const [kind, x] = variant(v);
  if (kind === "mute")
    return {
      type: "mute",
      until: obj(x)["until"] as number | null,
      mentions: obj(x)["mentions"] === true,
    };
  if (kind === "picture_format")
    return { type: "pictureFormat", format: x === "qoi" ? "qoi" : "original" };
  throw new Error(`Not a setting: ${JSON.stringify(v)}`);
}

function settingJson(s: Setting): Json {
  switch (s.type) {
    case "mute":
      return { mute: { until: s.until, mentions: s.mentions } };
    case "pictureFormat":
      return { picture_format: s.format };
    case "unknown":
      return { unknown: s.kind };
  }
}

/** Canonical field order per content type. */
const CONTENT_FIELDS: Record<Exclude<Content["type"], "unknown">, string[]> = {
  received: ["from", "sender", "message", "kind"],
  send: ["sender", "message", "kind"],
  sent: ["intent"],
  delivered: ["intent"],
  notice: ["text"],
  file: ["sender", "fileId", "name", "size", "incoming", "blob"],
  fileEnded: ["file", "ok", "blob"],
  fileAnswered: ["file", "accepted"],
  callStarted: ["sender", "incoming", "video"],
  callEnded: ["call", "duration", "declined"],
  receivedPrivately: ["from", "sender", "message", "kind"],
  sendPrivately: ["to", "sender", "message", "kind"],
  peerJoined: ["peer", "name"],
  peerLeft: ["peer", "name"],
  peerRenamed: ["peer", "old", "name"],
  topicSet: ["by", "name", "topic"],
  titleSet: ["by", "name", "title"],
  moderated: ["by", "name", "peer", "peerName", "role"],
  refused: ["event", "reason"],
  wantFriend: ["pk", "requestMessage", "nospam"],
  unwantFriend: ["pk"],
  readUpTo: ["graph", "event", "rank"],
  friendRequest: ["pk", "message"],
  mergeChat: ["chat", "bot", "into", "intoBot", "merged"],
  relayBot: ["chat", "bot", "relays"],
  fact: ["subject", "value"],
  wish: ["subject", "value"],
  chatInvite: ["from", "kind", "name", "invite"],
  answerInvite: ["invite", "join", "password"],
  inviteJoined: ["invite", "chat", "needsPassword"],
  setting: ["scope", "setting"],
  clearSetting: ["scope", "kind"],
  device: ["pk", "name"],
  deviceGone: ["pk"],
  newChat: ["kind", "name", "privacy"],
  joinChat: ["chatId", "password"],
  inviteToChat: ["chat", "friend"],
  chatJoined: ["intent", "chat"],
};

/** The kinds that JSON names differently. */
const JSON_NAMES: Record<string, string> = { callStarted: "call", wish: "want" };
const TYPE_NAMES = Object.fromEntries(Object.entries(JSON_NAMES).map(([t, j]) => [j, t]));

/** Content fields that hold bytes. JSON has them in hex. */
const BYTES: Partial<Record<Content["type"], string>> = {
  received: "message",
  send: "message",
  receivedPrivately: "message",
  sendPrivately: "message",
  file: "fileId",
  chatInvite: "invite",
  joinChat: "chatId",
};
const CHATS = new Set(["chat", "into"]);

function fieldOf(type: string, field: string, v: Json): unknown {
  if (v === null) return null;
  if (BYTES[type as Content["type"]] === field) return bytes(v);
  if (CHATS.has(field)) return chatOf(v);
  switch (field) {
    case "subject":
      return subjectOf(v);
    case "value":
      return valueOf(v);
    case "scope":
      return scopeOf(v);
    case "setting":
      return new Kept(settingOf(v));
    default:
      return v;
  }
}

function fieldJson(field: string, v: unknown): Json {
  if (v === null) return null;
  if (v instanceof Uint8Array) return hex(v);
  if (CHATS.has(field)) return chatJson(v as ChatId);
  switch (field) {
    case "subject":
      return subjectJson(v as Subject);
    case "value":
      return valueJson(v as Value);
    case "scope":
      return scopeJson(v as Scope);
    case "setting":
      return settingJson((v as Kept).value);
    default:
      return v as Json;
  }
}

function contentOf(v: Json): Content {
  const [kind, x] = variant(v);
  const type = (TYPE_NAMES[kind] ?? camel(kind)) as Exclude<Content["type"], "unknown">;
  const fields = CONTENT_FIELDS[type];
  if (fields === undefined) throw new Error(`Not content: ${JSON.stringify(v)}`);
  const c: Record<string, unknown> = { type };
  for (const f of fields) c[f] = fieldOf(type, f, obj(x)[snake(f)] ?? null);
  return c as unknown as Content;
}

function contentJson(c: Content): Json {
  if (c.type === "unknown") return { unknown: c.tag };
  const out: Obj = {};
  for (const f of CONTENT_FIELDS[c.type])
    out[snake(f)] = fieldJson(f, (c as unknown as Record<string, unknown>)[f]);
  return { [JSON_NAMES[c.type] ?? snake(c.type)]: out };
}

function eventOf(e: Obj): Event {
  return {
    graph: text(e["graph"]) as GraphId,
    author: text(e["author"]) as PublicKey,
    parents: items(e["parents"]).map((p) => text(p) as EventId),
    rank: num(e["rank"]),
    time: num(e["time"]),
    content: contentOf(e["content"]!),
  };
}

function eventJson(e: Event): Json {
  return {
    graph: e.graph,
    author: e.author,
    parents: [...e.parents],
    rank: e.rank,
    time: e.time,
    content: contentJson(e.content),
  };
}

/** Get the result of a decoder as JSON, or "error" if it throws. */
function decoded<T>(decode: () => T, json: (x: T) => Json): Json {
  let x: T;
  try {
    x = decode();
  } catch {
    return "error";
  }
  return json(x);
}

const ids = (v: Json | undefined): EventId[] => items(v).map((i) => text(i) as EventId);

function messageOf(v: Json): SessionMessage {
  const [kind, m] = variant(v);
  const o = obj(m);
  switch (kind) {
    case "hello":
      return { type: "hello", version: num(o["version"]), features: BigInt(num(o["features"])) };
    case "summary":
      return {
        type: "summary",
        graphs: items(m).map(
          (p) => [text(items(p)[0]) as GraphId, headsOf(text(items(p)[1]))] as const
        ),
      };
    case "heads":
      return { type: "heads", graph: text(o["graph"]) as GraphId, heads: ids(o["heads"]) };
    case "want":
      return { type: "want", ids: ids(m) };
    case "events":
      return { type: "events", events: items(m).map(bytes) };
    case "history":
      return {
        type: "history",
        graph: text(o["graph"]) as GraphId,
        before: ids(o["before"]),
        limit: num(o["limit"]),
      };
    case "want_blob":
      return { type: "wantBlob", blob: text(m) as never };
    case "no_blob":
      return { type: "noBlob", blob: text(m) as never };
    case "facts":
      return { type: "facts", facts: items(o["facts"]).map(factOf), all: o["all"] === true };
    case "call": {
      const [action, a] = variant(o["action"]);
      return {
        type: "call",
        friend: text(o["friend"]) as PublicKey,
        action:
          action === "connect"
            ? { type: "connect", video: obj(a)["video"] === true }
            : { type: "hangUp" },
      };
    }
    default:
      throw new Error(`Not a message: ${JSON.stringify(v)}`);
  }
}

const headsOf = (d: string): ReturnType<typeof headsDigest> => d as ReturnType<typeof headsDigest>;

function messageJson(m: SessionMessage): Json {
  switch (m.type) {
    case "hello":
      return { hello: { version: m.version, features: Number(m.features) } };
    case "summary":
      return { summary: m.graphs.map(([g, d]) => [g, d]) };
    case "heads":
      return { heads: { graph: m.graph, heads: [...m.heads] } };
    case "want":
      return { want: [...m.ids] };
    case "events":
      return { events: m.events.map(hex) };
    case "history":
      return { history: { graph: m.graph, before: [...m.before], limit: m.limit } };
    case "wantBlob":
      return { want_blob: m.blob };
    case "noBlob":
      return { no_blob: m.blob };
    case "facts":
      return { facts: { facts: m.facts.map(factJson), all: m.all } };
    case "call":
      return {
        call: {
          friend: m.friend,
          action: m.action.type === "connect" ? { connect: { video: m.action.video } } : "hang_up",
        },
      };
  }
}

/**
 * Convert replies to sorted JSON because reply order does not matter. Preserve
 * requested event order.
 */
function repliesJson(replies: readonly SessionMessage[]): Json {
  return sorted(
    replies.map((m): Json => {
      switch (m.type) {
        case "summary":
          return { summary: sorted(m.graphs.map(([g, d]) => [g, d])) };
        case "heads":
          return { heads: { graph: m.graph, heads: sorted([...m.heads]) } };
        case "want":
          return { want: sorted([...m.ids]) };
        case "history":
          return { history: { graph: m.graph, before: sorted([...m.before]), limit: m.limit } };
        default:
          return messageJson(m);
      }
    })
  );
}

const factsJson = (f: Facts): Json => sorted(f.all().map(factJson));

function stateJson(s: AccountState): Json {
  return {
    facts: factsJson(s.facts),
    friends: sorted(
      [...s.friends]
        .filter(([, f]) => f.wanted || f.request !== null)
        .map(([pk, f]) => ({ pk, wanted: f.wanted, request: f.request }))
    ),
    merges: sorted(
      [...s.merges.values()].map((m) => ({
        chat: chatJson(m.chat),
        bot: m.bot,
        into: chatJson(m.into),
        into_bot: m.intoBot,
      }))
    ),
    relay_bots: sorted(
      [...s.relayBots.values()].map((r) => ({ chat: chatJson(r.chat), bot: r.bot }))
    ),
    read: sorted([...s.read].map(([graph, [rank, event]]) => ({ graph, rank, event }))),
    settings: sorted(
      [...s.settings.values()].flatMap((kinds) =>
        [...kinds.values()].map((k) => ({
          scope: scopeJson(k.scope),
          kind: k.kind,
          setting: settingJson(k.setting.value),
          bytes: k.setting.bytes === null ? null : hex(k.setting.bytes),
        }))
      )
    ),
    invites: sorted(
      [...s.invites].map(([invite, v]) => ({
        invite,
        from: v.from,
        kind: v.kind,
        name: v.name,
        status: v.status.type,
        chat: v.chat === null ? null : chatJson(v.chat),
        needs_password: v.status.type === "failed" && v.status.needsPassword,
      }))
    ),
    devices: sorted([...s.devices].map(([pk, name]) => ({ pk, name }))),
    chats_joined: sorted(
      [...s.chats].map(([intent, c]) => ({ intent, chat: c === null ? null : chatJson(c) }))
    ),
  };
}

const countsJson = (s: EventStore): Json =>
  sorted(s.graphIds.map((graph) => ({ graph, count: s.countIn(graph) })));

// Labels

class Labels {
  readonly labels: ReadonlyMap<string, Json>;

  constructor(labels: ReadonlyMap<string, Json>) {
    this.labels = labels;
  }

  resolve(v: Json | undefined): Json {
    if (v === undefined) return null;
    if (typeof v === "string") {
      const found = this.labels.get(v);
      if (found !== undefined) return found;
      if (v.length > 0 && "%&$@#".includes(v[0]!)) throw new Error(`No label ${v}`);
      return v;
    }
    if (Array.isArray(v)) return v.map((x) => this.resolve(x));
    if (v !== null && typeof v === "object") {
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, this.resolve(x)]));
    }
    return v;
  }

  withEvent(label: string, b: Uint8Array): Labels {
    return new Labels(new Map([...this.labels, [`@${label}`, idOf(b)], [`#${label}`, hex(b)]]));
  }

  static of(file: Obj): Labels {
    const m = new Map<string, Json>();
    for (const [k, v] of Object.entries(obj(file["keys"])))
      m.set(`%${k}`, new Labels(m).resolve(v));
    for (const [k, v] of Object.entries(obj(file["chats"])))
      m.set(`&${k}`, new Labels(m).resolve(v));
    for (const [k, v] of Object.entries(obj(file["graphs"])))
      m.set(`$${k}`, graphOf(variant(new Labels(m).resolve(v))));
    return new Labels(m);
  }
}

function graphOf([kind, x]: [string, Json]): GraphId {
  switch (kind) {
    case "account":
      return accountGraph(text(x) as PublicKey);
    case "friend":
      return friendGraph(text(items(x)[0]) as PublicKey, text(items(x)[1]) as PublicKey);
    case "group":
    case "conference":
      return chatGraph({ kind, id: text(x) });
    default:
      throw new Error(`Not a graph: ${kind}`);
  }
}

/** Store test case events by label and event chains by name. */
class Pool {
  readonly events: [string, Uint8Array][] = [];
  readonly chains = new Map<string, string[]>();

  bytesOf(label: string): Uint8Array[] {
    const chain = this.chains.get(label);
    if (chain !== undefined) return chain.flatMap((l) => this.bytesOf(l));
    const found = this.events.find(([l]) => l === label);
    if (found === undefined) throw new Error(`No event ${label}`);
    return [found[1]];
  }

  store(labels: Json | undefined): EventStore {
    const s = new EventStore();
    for (const l of items(labels)) for (const b of this.bytesOf(text(l))) tryInsert(s, b);
    return s;
  }
}

function tryInsert(s: EventStore, b: Uint8Array): boolean {
  try {
    s.insert(b);
    return true;
  } catch {
    return false;
  }
}

/** Collect assertion failures for a test case. */
class Check {
  readonly failures: string[] = [];

  check(what: string, expected: unknown, actual: unknown): void {
    const e = canonical(expected ?? null);
    const a = canonical(actual ?? null);
    if (e !== a) this.failures.push(`${what}\n  expected ${e}\n  actual   ${a}`);
  }
}

/** Check the bytes given for each event, and add the labels. */
function pool(c: Check, base: Labels, defaults: Json | undefined, testCase: Obj): [Pool, Labels] {
  const p = new Pool();
  let labels = base;
  const ranks = new Map<EventId, number>();
  for (const entryJson of items(testCase["events"])) {
    const entry = obj(entryJson);
    const merged = { ...obj(defaults), ...entry };
    if (entry["raw"] !== undefined) {
      const label = text(entry["label"]);
      const b = bytes(entry["raw"]);
      p.events.push([label, b]);
      labels = labels.withEvent(label, b);
    } else if (typeof entry["chain"] === "string") {
      const name = entry["chain"];
      const resolved = obj(labels.resolve(merged));
      const after = entry["after"];
      let parent = typeof after === "string" ? idOf(p.bytesOf(after)[0]!) : null;
      const members: string[] = [];
      for (let i = 0; i < num(entry["count"]); i++) {
        const e: Event = {
          graph: text(resolved["graph"]) as GraphId,
          author: text(resolved["author"]) as PublicKey,
          parents: parent === null ? [] : [parent],
          rank: parent === null ? 0 : ranks.get(parent)! + 1,
          time: i,
          content: { type: "notice", text: `${i}` },
        };
        const b = encodeEvent(e);
        const label = `${name}${i}`;
        p.events.push([label, b]);
        members.push(label);
        labels = labels.withEvent(label, b);
        parent = idOf(b);
        ranks.set(parent, e.rank);
      }
      p.chains.set(name, members);
    } else {
      const resolved = obj(labels.resolve(merged));
      const parents = ids(resolved["parents"]);
      const known = parents.flatMap((i) => ranks.get(i) ?? []);
      const rank =
        resolved["rank"] !== undefined && resolved["rank"] !== null
          ? num(resolved["rank"])
          : known.length === 0
            ? 0
            : Math.max(...known) + 1;
      const e: Event = {
        graph: text(resolved["graph"]) as GraphId,
        author: text(resolved["author"]) as PublicKey,
        parents,
        rank,
        time: num(resolved["time"]),
        content: contentOf(resolved["content"]!),
      };
      const b = encodeEvent(e);
      const label = text(entry["label"]);
      c.check(`${label}: bytes`, entry["bytes"], hex(b));
      p.events.push([label, b]);
      labels = labels.withEvent(label, b);
      ranks.set(idOf(b), rank);
    }
  }
  return [p, labels];
}

type Case = [string, (c: Check) => void];

function cases(file: string, run: (file: Obj) => Case[]): void {
  const json = obj(
    JSON.parse(readFileSync(new URL(`conformance/${file}.json`, import.meta.url), "utf8")) as Json
  );
  test(file, () => {
    const failed = run(json).flatMap(([name, t]) => {
      const c = new Check();
      try {
        t(c);
      } catch (e) {
        c.failures.push(`threw ${String(e)}`);
      }
      return c.failures.length === 0 ? [] : [`${file}: ${name}\n${c.failures.join("\n")}`];
    });
    assert.deepEqual(failed, []);
  });
}

const list = (file: Obj, k: string): Obj[] => items(file[k]).map(obj);
const named = (c: Obj): string => text(c["name"]);

// The files

function idOfJson([kind, x]: [string, Json]): string {
  switch (kind) {
    case "blob":
      return blobOf(bytes(x));
    case "heads":
      return headsDigest(ids(x));
    default:
      return graphOf([kind, x]);
  }
}

const decodedMessage = (v: Json | undefined): Json =>
  decoded(
    () => decodeMessage(bytes(v)),
    (m) => (m === null ? null : messageJson(m))
  );

/** Decode a setting from a wrapping event. */
function decodeKept(b: Uint8Array): Kept {
  const zero = "00".repeat(32);
  const event = encodeEvent({
    graph: zero as GraphId,
    author: zero as PublicKey,
    parents: [],
    rank: 0,
    time: 0,
    content: {
      type: "setting",
      scope: { type: "account" },
      setting: new Kept({ type: "unknown", kind: 0 }, b),
    },
  });
  const content = decodeEvent(event).content;
  if (content.type !== "setting") throw new Error("Not a setting");
  return content.setting;
}

cases("codec", (file) => [
  ...list(file, "ids").map((c): Case => [
    named(c),
    (ch) => ch.check("id", c["id"], idOfJson(variant(c["of"]))),
  ]),
  ...list(file, "events").map((c): Case => [
    named(c),
    (ch) => {
      const encoded = encodeEvent(eventOf(obj(c["event"])));
      ch.check("bytes", c["bytes"], hex(encoded));
      ch.check("id", c["id"], idOf(encoded));
      ch.check(
        "decoded",
        c["event"],
        decoded(() => decodeEvent(bytes(c["bytes"])), eventJson)
      );
    },
  ]),
  ...list(file, "event_decodings").map((c): Case => [
    named(c),
    (ch) =>
      ch.check(
        "event",
        c["event"],
        decoded(() => decodeEvent(bytes(c["bytes"])), eventJson)
      ),
  ]),
  ...list(file, "messages").map((c): Case => [
    named(c),
    (ch) => {
      ch.check("bytes", c["bytes"], hex(encodeMessage(messageOf(c["message"]!))));
      ch.check("decoded", c["message"], decodedMessage(c["bytes"]));
    },
  ]),
  ...list(file, "message_decodings").map((c): Case => [
    named(c),
    (ch) => ch.check("message", c["message"], decodedMessage(c["bytes"])),
  ]),
  ...list(file, "packets").map((c): Case => [
    named(c),
    (ch) => ch.check("packets", c["packets"], Frame.frames(bytes(c["message"])).map(hex)),
  ]),
  ...list(file, "reassembly").map((c): Case => [
    named(c),
    (ch) => {
      const r = new Frame.Reassembler();
      ch.check(
        "results",
        c["results"],
        items(c["packets"]).map((p) =>
          decoded(
            () => r.push(bytes(p)),
            (m) => (m === null ? null : hex(m))
          )
        )
      );
    },
  ]),
  ...list(file, "setting_edits").map((c): Case => [
    named(c),
    (ch) => {
      const edited = decodeKept(bytes(c["setting"])).with(settingOf(c["value"]!)).bytes;
      ch.check("bytes", c["bytes"], edited === null ? null : hex(edited));
    },
  ]),
  ...list(file, "pairing").map((c): Case => [
    named(c),
    (ch) => {
      const link = PairingLink.parse(text(c["link"]));
      ch.check("address", c["address"], link?.address.toLowerCase());
      ch.check("code", c["code"], link?.code);
      ch.check("request", c["request"], link?.requestMessage);
    },
  ]),
]);

cases("state", (file) => {
  const base = Labels.of(file);
  const defaults = file["defaults"];
  const account = text(base.resolve(obj(defaults)["graph"])) as GraphId;
  return [
    ...list(file, "account_states").map((c): Case => [
      named(c),
      (ch) => {
        const [p, labels] = pool(ch, base, defaults, c);
        const fold = (events: Uint8Array[]): Json => {
          const s = new EventStore();
          for (const e of events) tryInsert(s, e);
          return stateJson(AccountState.of(account, s));
        };
        const now = fold(p.events.map(([, b]) => b));
        ch.check(
          "state, from the events reversed",
          now,
          fold(p.events.map(([, b]) => b).reverse())
        );
        ch.check("state", labels.resolve(c["state"]), now);
      },
    ]),
    ...list(file, "live_facts").map((c): Case => [
      named(c),
      (ch) => {
        const facts = new Facts();
        for (const [s, v] of items(base.resolve(c["before"])).map(factOf)) facts.set(s, v);
        facts.update(items(base.resolve(c["update"])).map(factOf));
        ch.check("after", base.resolve(c["after"]), factsJson(facts));
      },
    ]),
  ];
});

cases("store", (file) => {
  const base = Labels.of(file);
  const defaults = file["defaults"];
  return list(file, "stores").map((c): Case => [
    named(c),
    (ch) => {
      const [p, labels] = pool(ch, base, defaults, c);
      const s = new EventStore();
      const results = items(c["inserts"])
        .flatMap((l) => p.bytesOf(text(l)))
        .map((b) => tryInsert(s, b));
      ch.check("results", c["results"], results);
      ch.check(
        "graphs",
        labels.resolve(c["graphs"]),
        sorted(
          s.graphIds.map((graph) => ({
            graph,
            heads: sorted(s.headsOf(graph)),
            frontier: sorted(s.frontier(graph).map(([i]) => i)),
            count: s.countIn(graph),
          }))
        )
      );
      if (Array.isArray(c["display"])) {
        ch.check(
          "display_order",
          labels.resolve(c["display_order"]),
          items(labels.resolve(c["display"])).map((g) =>
            s.displayOrder(text(g) as GraphId).map(([i]) => i)
          )
        );
      }
    },
  ]);
});

/**
 * Exchange sync messages between a home store and a replica until idle. Return
 * false if the exchange exceeds the round limit.
 */
function converse(home: EventStore, replica: Replica, start: SessionMessage[]): boolean {
  let toReplica = start;
  for (let round = 0; round < MAX_ROUNDS && toReplica.length > 0; round++) {
    const next: SessionMessage[] = [];
    for (const message of toReplica) {
      for (const reply of replica.received(message)) {
        if (reply.type === "events") for (const e of reply.events) tryInsert(home, e);
        else next.push(...Session.answer(home, reply));
      }
    }
    toReplica = next;
  }
  return toReplica.length === 0;
}

cases("session", (file) => {
  const base = Labels.of(file);
  const defaults = file["defaults"];
  const results = new Set(["replies", "event", "push", "replica", "home"]);
  return [
    ...list(file, "answers")
      .filter((c) => c["role"] !== "home")
      .map((c): Case => [
        named(c),
        (ch) => {
          const [p, labels] = pool(ch, base, defaults, c);
          const s = p.store(c["store"]);
          const message =
            c["message"] === "summary"
              ? Session.summary(s)
              : messageOf(labels.resolve(c["message"]));
          ch.check(
            "replies",
            labels.resolve(c["replies"]),
            repliesJson(Session.answer(s, message))
          );
        },
      ]),
    ...list(file, "replicas").map((c): Case => [
      named(c),
      (ch) => {
        const [p, labels0] = pool(ch, base, defaults, c);
        let labels = labels0;
        const home = p.store(c["home_store"]);
        const replica = Replica.of(
          text(labels.resolve(c["device"])) as PublicKey,
          text(labels.resolve(c["home"])) as PublicKey,
          new EventStore()
        );
        items(c["steps"]).forEach((stepJson, n) => {
          const step = obj(stepJson);
          const actions = Object.entries(step).filter(([k]) => !results.has(k));
          if (actions.length !== 1) throw new Error(`Not a step: ${canonical(step)}`);
          const [action, spec] = actions[0]!;
          const what = `step ${n + 1}, ${action}`;
          switch (action) {
            case "receive":
              ch.check(
                `${what}: replies`,
                labels.resolve(step["replies"]),
                repliesJson(replica.received(messageOf(labels.resolve(spec))))
              );
              break;
            case "offline":
              replica.offline();
              break;
            case "home_add":
              for (const l of items(spec)) for (const b of p.bytesOf(text(l))) tryInsert(home, b);
              break;
            case "author": {
              const a = obj(labels.resolve(spec));
              const authored = replica.author(
                text(a["graph"]) as GraphId,
                num(a["time"]),
                contentOf(a["content"]!)
              );
              labels = labels.withEvent(text(a["label"]), authored.bytes);
              for (const m of authored.messages)
                if (m.type === "events") for (const e of m.events) tryInsert(home, e);
              ch.check(
                `${what}: event`,
                labels.resolve(step["event"]),
                decoded(() => decodeEvent(authored.bytes), eventJson)
              );
              ch.check(
                `${what}: push`,
                labels.resolve(step["push"]),
                repliesJson(authored.messages)
              );
              break;
            }
            case "converse": {
              const start =
                spec === "session"
                  ? [HELLO, Session.summary(home)]
                  : items(labels.resolve(spec)).map(messageOf);
              if (!converse(home, replica, start)) {
                ch.check(`${what}: the session never ends`, null, true);
              } else {
                ch.check(
                  `${what}: replica`,
                  labels.resolve(step["replica"]),
                  countsJson(replica.kept!)
                );
                ch.check(`${what}: home`, labels.resolve(step["home"]), countsJson(home));
              }
              break;
            }
            default:
              throw new Error(`Not a step: ${action}`);
          }
        });
      },
    ]),
  ];
});
