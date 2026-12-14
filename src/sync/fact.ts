import { blobId, bytesOf, chatKey, encodeChat, publicKey, readChat } from "./ids.ts";
import type { BlobId, ChatId, PublicKey } from "./ids.ts";
import * as MsgPack from "./msgpack.ts";
import type { Fields, Reader } from "./msgpack.ts";

// Facts are what Tox tells us about the account, friends, chats and chat
// members. Each fact is a value of a subject. A wish is a fact that a device
// wants to be true.

export type Subject =
  | { readonly type: "account" }
  | { readonly type: "friend"; readonly pk: PublicKey }
  | { readonly type: "chat"; readonly chat: ChatId }
  | { readonly type: "peer"; readonly chat: ChatId; readonly pk: PublicKey };

/** Get a key for maps of subjects. The account sorts first, then friends, chats and chat members. */
export function subjectKey(s: Subject): string {
  switch (s.type) {
    case "account":
      return "0";
    case "friend":
      return `1${s.pk}`;
    case "chat":
      return `2${chatKey(s.chat)}`;
    case "peer":
      return `3${chatKey(s.chat)}${s.pk}`;
  }
}

/** Encode the account as a bare tag, and other subjects as `[tag, payload]`. */
export function encodeSubject(s: Subject): Uint8Array {
  switch (s.type) {
    case "account":
      return MsgPack.uint(0);
    case "friend":
      return MsgPack.array(MsgPack.uint(1), MsgPack.bin(bytesOf(s.pk)));
    case "chat":
      return MsgPack.array(MsgPack.uint(2), encodeChat(s.chat));
    case "peer":
      return MsgPack.array(
        MsgPack.uint(3),
        MsgPack.array(encodeChat(s.chat), MsgPack.bin(bytesOf(s.pk)))
      );
  }
}

export function readSubject(r: Reader): Subject {
  return r.variant<Subject>(
    (f, tag) => {
      switch (tag) {
        case 1:
          return { type: "friend", pk: publicKey(f.field((g) => g.key())) };
        case 2:
          return { type: "chat", chat: f.field(readChat) };
        case 3:
          return f.struct((g) => ({
            type: "peer",
            chat: g.field(readChat),
            pk: publicKey(g.field((h) => h.key())),
          }));
        default:
          return undefined;
      }
    },
    (tag) => (tag === 0 ? { type: "account" } : r.fail("Unknown subject"))
  );
}

// Tox enums. We send each value as its position in the list.

export const USER_STATUSES = ["online", "away", "busy"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const CONNECTIONS = ["none", "tcp", "udp"] as const;
export type Connection = (typeof CONNECTIONS)[number];

export const ROLES = ["founder", "moderator", "user", "observer"] as const;
export type Role = (typeof ROLES)[number];

export const PRIVACIES = ["public", "private"] as const;
export type Privacy = (typeof PRIVACIES)[number];

export const VOICE_STATES = ["everyone", "moderators", "founder"] as const;
export type VoiceState = (typeof VOICE_STATES)[number];

/** Encode a Tox enum value. */
export function encodeEnum<E extends string>(values: readonly E[], e: E): Uint8Array {
  return MsgPack.uint(values.indexOf(e));
}

/** Read one of Tox's enums. Return null for values we don't know (e.g. one that a newer version gave a payload). */
export function readEnum<E extends string>(r: Reader, values: readonly E[]): E | null {
  return r.variant<E | null>(
    (f) => {
      f.skipRest();
      return null;
    },
    (n) => values[n] ?? null
  );
}

/**
 * Call state at the home. A call is either ringing for a device to answer or
 * active on an account device.
 */
export type CallState =
  | { readonly type: "none" }
  | { readonly type: "ringing"; readonly video: boolean }
  | { readonly type: "answered" };

/** Sync value union. A subject can store at most one value per wire tag. */
export type Value =
  | { readonly type: "name"; readonly name: string }
  | { readonly type: "statusMessage"; readonly message: string }
  | { readonly type: "status"; readonly status: UserStatus }
  | { readonly type: "connection"; readonly connection: Connection }
  | { readonly type: "typing"; readonly typing: boolean }
  | { readonly type: "topic"; readonly topic: string }
  | { readonly type: "role"; readonly role: Role }
  | { readonly type: "privacy"; readonly privacy: Privacy }
  | { readonly type: "peerLimit"; readonly limit: number }
  /** An empty password means none. */
  | { readonly type: "password"; readonly password: string }
  | { readonly type: "topicLock"; readonly locked: boolean }
  | { readonly type: "voiceState"; readonly state: VoiceState }
  | { readonly type: "joined"; readonly joined: boolean }
  /** Per-chat display name overriding the account name. */
  | { readonly type: "selfName"; readonly name: string }
  | { readonly type: "present"; readonly present: boolean }
  | { readonly type: "address"; readonly address: Uint8Array }
  | { readonly type: "call"; readonly state: CallState }
  /** If `relays` is true, the home relays account calls to linked devices. */
  | { readonly type: "callRelay"; readonly relays: boolean }
  /** Local public key for this group. */
  | { readonly type: "selfKey"; readonly pk: PublicKey }
  | { readonly type: "avatar"; readonly blob: BlobId | null }
  /** Unrecognised value from a newer protocol version or unknown Tox enum. */
  | { readonly type: "unknown"; readonly kind: number };

const VALUE_KINDS = [
  "name",
  "statusMessage",
  "status",
  "connection",
  "typing",
  "topic",
  "role",
  "privacy",
  "peerLimit",
  "password",
  "topicLock",
  "voiceState",
  "joined",
  "selfName",
  "present",
  "address",
  "call",
  "callRelay",
  "selfKey",
  "avatar",
] as const satisfies readonly Value["type"][];

export function valueKind(v: Value): number {
  return v.type === "unknown" ? v.kind : VALUE_KINDS.indexOf(v.type);
}

function encodeCall(state: CallState): Uint8Array {
  switch (state.type) {
    case "none":
      return MsgPack.uint(0);
    case "ringing":
      return MsgPack.array(MsgPack.uint(1), MsgPack.bool(state.video));
    case "answered":
      return MsgPack.uint(2);
  }
}

/** Encode a value as `[kind, value]`. Never encode unknown values because stores retain raw bytes. */
export function encodeValue(v: Value): Uint8Array {
  const payload = ((): Uint8Array => {
    switch (v.type) {
      case "name":
      case "selfName":
        return MsgPack.str(v.name);
      case "statusMessage":
        return MsgPack.str(v.message);
      case "status":
        return encodeEnum(USER_STATUSES, v.status);
      case "connection":
        return encodeEnum(CONNECTIONS, v.connection);
      case "typing":
        return MsgPack.bool(v.typing);
      case "topic":
        return MsgPack.str(v.topic);
      case "role":
        return encodeEnum(ROLES, v.role);
      case "privacy":
        return encodeEnum(PRIVACIES, v.privacy);
      case "peerLimit":
        return MsgPack.uint(v.limit);
      case "password":
        return MsgPack.str(v.password);
      case "topicLock":
        return MsgPack.bool(v.locked);
      case "voiceState":
        return encodeEnum(VOICE_STATES, v.state);
      case "joined":
        return MsgPack.bool(v.joined);
      case "present":
        return MsgPack.bool(v.present);
      case "address":
        return MsgPack.bin(v.address);
      case "call":
        return encodeCall(v.state);
      case "callRelay":
        return MsgPack.bool(v.relays);
      case "selfKey":
        return MsgPack.bin(bytesOf(v.pk));
      case "avatar":
        return MsgPack.optOf(v.blob, (b) => MsgPack.bin(bytesOf(b)));
      case "unknown":
        throw new Error("Unknown values are not written");
    }
  })();
  return MsgPack.array(MsgPack.uint(valueKind(v)), payload);
}

function readCall(r: Reader): CallState | null {
  return r.variant<CallState | null>(
    (f, tag) => (tag === 1 ? { type: "ringing", video: f.field((g) => g.bool()) } : undefined),
    (tag) => (tag === 0 ? { type: "none" } : tag === 2 ? { type: "answered" } : null)
  );
}

function readKnownValue(f: Fields, kind: number): Value | undefined {
  const unknown: Value = { type: "unknown", kind };
  const tox = <E extends string>(values: readonly E[]): E | null =>
    f.field((r) => readEnum(r, values));
  switch (VALUE_KINDS[kind]) {
    case "name":
      return { type: "name", name: f.field((r) => r.str()) };
    case "statusMessage":
      return { type: "statusMessage", message: f.field((r) => r.str()) };
    case "status": {
      const status = tox(USER_STATUSES);
      return status === null ? unknown : { type: "status", status };
    }
    case "connection": {
      const connection = tox(CONNECTIONS);
      return connection === null ? unknown : { type: "connection", connection };
    }
    case "typing":
      return { type: "typing", typing: f.field((r) => r.bool()) };
    case "topic":
      return { type: "topic", topic: f.field((r) => r.str()) };
    case "role": {
      const role = tox(ROLES);
      return role === null ? unknown : { type: "role", role };
    }
    case "privacy": {
      const privacy = tox(PRIVACIES);
      return privacy === null ? unknown : { type: "privacy", privacy };
    }
    case "peerLimit":
      return { type: "peerLimit", limit: f.field((r) => r.word32()) };
    case "password":
      return { type: "password", password: f.field((r) => r.str()) };
    case "topicLock":
      return { type: "topicLock", locked: f.field((r) => r.bool()) };
    case "voiceState": {
      const state = tox(VOICE_STATES);
      return state === null ? unknown : { type: "voiceState", state };
    }
    case "joined":
      return { type: "joined", joined: f.field((r) => r.bool()) };
    case "selfName":
      return { type: "selfName", name: f.field((r) => r.str()) };
    case "present":
      return { type: "present", present: f.field((r) => r.bool()) };
    case "address":
      return { type: "address", address: f.field((r) => r.bin()) };
    case "call": {
      const state = f.field(readCall);
      return state === null ? unknown : { type: "call", state };
    }
    case "callRelay":
      return { type: "callRelay", relays: f.field((r) => r.bool()) };
    case "selfKey":
      return { type: "selfKey", pk: publicKey(f.field((r) => r.key())) };
    case "avatar":
      return { type: "avatar", blob: f.optional((r) => blobId(r.key())) };
    default:
      return undefined;
  }
}

export function readValue(r: Reader): Value {
  return r.variant(readKnownValue, (kind) => ({ type: "unknown", kind }));
}

export type Fact = readonly [Subject, Value];

/** Values by subject and kind. */
export class Facts {
  readonly #facts = new Map<string, { subject: Subject; values: Map<number, Value> }>();

  copy(): Facts {
    const out = new Facts();
    for (const [s, v] of this.all()) out.set(s, v);
    return out;
  }

  of(subject: Subject): Value[] {
    const values = this.#facts.get(subjectKey(subject))?.values;
    return values === undefined
      ? []
      : [...values.entries()].sort(([a], [b]) => a - b).map(([, v]) => v);
  }

  /** Get all facts, by subject and kind. */
  all(): Fact[] {
    return [...this.#facts.keys()].sort().flatMap((k) => {
      const { subject } = this.#facts.get(k)!;
      return this.of(subject).map((v): Fact => [subject, v]);
    });
  }

  set(subject: Subject, value: Value): void {
    const key = subjectKey(subject);
    let entry = this.#facts.get(key);
    if (entry === undefined) {
      entry = { subject, values: new Map() };
      this.#facts.set(key, entry);
    }
    entry.values.set(valueKind(value), value);
  }

  /** Apply live facts. `Present(false)` removes the subject. */
  update(updates: readonly Fact[]): void {
    for (const [s, v] of updates) {
      if (v.type === "present" && !v.present) this.#facts.delete(subjectKey(s));
      else this.set(s, v);
    }
  }

  clear(): void {
    this.#facts.clear();
  }
}

/**
 * Return true for facts that change rarely enough to keep as events. The rest
 * are live facts, and we only send them within a session.
 */
export function isKept(s: Subject, v: Value): boolean {
  if (s.type === "peer") return false;
  switch (v.type) {
    case "connection":
    case "typing":
    case "present":
    case "call":
    case "callRelay":
      return false;
    case "status":
      return s.type !== "friend";
    default:
      return true;
  }
}

/** Return true if a device may wish for this fact, i.e. if the home can make Tox match it. */
export function isWishable(s: Subject, v: Value): boolean {
  switch (s.type) {
    case "account":
      return (
        v.type === "name" ||
        v.type === "statusMessage" ||
        v.type === "status" ||
        v.type === "avatar"
      );
    case "chat":
      if (s.chat.kind === "conference")
        return v.type === "name" || (v.type === "joined" && !v.joined);
      switch (v.type) {
        case "topic":
        case "privacy":
        case "peerLimit":
        case "password":
        case "topicLock":
        case "voiceState":
        case "selfName":
          return true;
        case "joined":
          return !v.joined;
        default:
          return false;
      }
    case "peer":
      return s.chat.kind === "group" && (v.type === "role" || (v.type === "present" && !v.present));
    case "friend":
      return false;
  }
}
