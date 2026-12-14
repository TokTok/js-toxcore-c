import {
  encodeEnum,
  encodeSubject,
  encodeValue,
  PRIVACIES,
  readEnum,
  readSubject,
  readValue,
  ROLES,
} from "./fact.ts";
import type { Privacy, Role, Subject, Value } from "./fact.ts";
import {
  blobId,
  bytesOf,
  CHAT_KINDS,
  encodeChat,
  eventId,
  graphId,
  publicKey,
  readChat,
} from "./ids.ts";
import type { BlobId, ChatId, ChatKind, EventId, GraphId, PublicKey } from "./ids.ts";
import * as MsgPack from "./msgpack.ts";
import type { Fields, Reader } from "./msgpack.ts";
import { encodeScope, Kept, MAX_TIME, readScope } from "./setting.ts";
import type { Scope } from "./setting.ts";

// Events are immutable. An event ID hashes the raw event bytes. We derive all
// account state from events.

export const MESSAGE_KINDS = ["normal", "action"] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];

/**
 * Event payload variants. Conversation types start at tag 0 and account types
 * start at tag 64. Messages store raw Tox bytes. Clients decode message bytes
 * only on display. The `sender` field records the author name at send time.
 */
export type Content =
  /** A message in a group or conference. */
  | {
      readonly type: "received";
      readonly from: PublicKey | null;
      readonly sender: string;
      readonly message: Uint8Array;
      readonly kind: MessageKind;
    }
  /** Request the home to send a message. */
  | {
      readonly type: "send";
      readonly sender: string;
      readonly message: Uint8Array;
      readonly kind: MessageKind;
    }
  /** Tox took the `send`. */
  | { readonly type: "sent"; readonly intent: EventId }
  | { readonly type: "delivered"; readonly intent: EventId }
  | { readonly type: "notice"; readonly text: string }
  /** For a file from a device, `blob` is the blob that the device asks the home to send. */
  | {
      readonly type: "file";
      readonly sender: string;
      readonly fileId: Uint8Array | null;
      readonly name: string;
      readonly size: number;
      readonly incoming: boolean;
      readonly blob: BlobId | null;
    }
  /** If `ok` is true, `blob` stores the home file copy. */
  | {
      readonly type: "fileEnded";
      readonly file: EventId;
      readonly ok: boolean;
      readonly blob: BlobId | null;
    }
  /** A device accepts or declines a file. */
  | { readonly type: "fileAnswered"; readonly file: EventId; readonly accepted: boolean }
  | {
      readonly type: "callStarted";
      readonly sender: string;
      readonly incoming: boolean;
      readonly video: boolean;
    }
  /**
   * `duration` is the connected time in ms, or null if the call didn't
   * connect. `declined` is true if it rang here and the user declined.
   */
  | {
      readonly type: "callEnded";
      readonly call: EventId;
      readonly duration: number | null;
      readonly declined: boolean;
    }
  /** A private message in a group. */
  | {
      readonly type: "receivedPrivately";
      readonly from: PublicKey;
      readonly sender: string;
      readonly message: Uint8Array;
      readonly kind: MessageKind;
    }
  /** A device asks the home to send this privately. */
  | {
      readonly type: "sendPrivately";
      readonly to: PublicKey;
      readonly sender: string;
      readonly message: Uint8Array;
      readonly kind: MessageKind;
    }
  | { readonly type: "peerJoined"; readonly peer: PublicKey; readonly name: string }
  /** The `name` field stores the peer name at departure. */
  | { readonly type: "peerLeft"; readonly peer: PublicKey; readonly name: string }
  | {
      readonly type: "peerRenamed";
      readonly peer: PublicKey;
      readonly old: string;
      readonly name: string;
    }
  /** The `by` field is null when the author public key is unknown. */
  | {
      readonly type: "topicSet";
      readonly by: PublicKey | null;
      readonly name: string;
      readonly topic: string;
    }
  /**
   * Chat name update for a conference title or group name. The `by` field matches
   * `topicSet`.
   */
  | {
      readonly type: "titleSet";
      readonly by: PublicKey | null;
      readonly name: string;
      readonly title: string;
    }
  /** `by` gave `peer` a role, or kicked them if `role` is null. The keys are as in `topicSet`. */
  | {
      readonly type: "moderated";
      readonly by: PublicKey | null;
      readonly name: string;
      readonly peer: PublicKey | null;
      readonly peerName: string;
      readonly role: Role | null;
    }
  /** An event from a device that the home took but can't carry out. `reason` says why. */
  | { readonly type: "refused"; readonly event: EventId; readonly reason: string }
  | {
      readonly type: "wantFriend";
      readonly pk: PublicKey;
      readonly requestMessage: string | null;
      readonly nospam: number | null;
    }
  | { readonly type: "unwantFriend"; readonly pk: PublicKey }
  | {
      readonly type: "readUpTo";
      readonly graph: GraphId;
      readonly event: EventId;
      readonly rank: number;
    }
  | { readonly type: "friendRequest"; readonly pk: PublicKey; readonly message: string }
  | {
      readonly type: "mergeChat";
      readonly chat: ChatId;
      readonly bot: PublicKey;
      readonly into: ChatId;
      readonly intoBot: PublicKey;
      readonly merged: boolean;
    }
  | {
      readonly type: "relayBot";
      readonly chat: ChatId;
      readonly bot: PublicKey;
      readonly relays: boolean;
    }
  | { readonly type: "fact"; readonly subject: Subject; readonly value: Value }
  | { readonly type: "wish"; readonly subject: Subject; readonly value: Value }
  /** `name` is empty for conferences. `invite` is the data Tox joins the chat with. */
  | {
      readonly type: "chatInvite";
      readonly from: PublicKey;
      readonly kind: ChatKind;
      readonly name: string;
      readonly invite: Uint8Array;
    }
  /** Join or decline an invite. `password` is for groups that have one. */
  | {
      readonly type: "answerInvite";
      readonly invite: EventId;
      readonly join: boolean;
      readonly password: string | null;
    }
  /**
   * `chat` is the chat joined, or null if Tox refused. `needsPassword` is
   * true if the password was missing or wrong.
   */
  | {
      readonly type: "inviteJoined";
      readonly invite: EventId;
      readonly chat: ChatId | null;
      readonly needsPassword: boolean;
    }
  | { readonly type: "setting"; readonly scope: Scope; readonly setting: Kept }
  | { readonly type: "clearSetting"; readonly scope: Scope; readonly kind: number }
  | { readonly type: "device"; readonly pk: PublicKey; readonly name: string }
  | { readonly type: "deviceGone"; readonly pk: PublicKey }
  /** Asks the home to found a group or conference. Only groups have a `privacy`. */
  | {
      readonly type: "newChat";
      readonly kind: ChatKind;
      readonly name: string;
      readonly privacy: Privacy;
    }
  /** Asks the home to join a public group by chat ID. */
  | { readonly type: "joinChat"; readonly chatId: Uint8Array; readonly password: string | null }
  | { readonly type: "inviteToChat"; readonly chat: ChatId; readonly friend: PublicKey }
  /** The result of a `newChat` or `joinChat`. `chat` is null if Tox refused. */
  | { readonly type: "chatJoined"; readonly intent: EventId; readonly chat: ChatId | null }
  /** Content from a newer version. We store such content and pass it on, but don't understand it. */
  | { readonly type: "unknown"; readonly tag: number };

type Known = Exclude<Content["type"], "unknown">;

export const TAGS: { readonly [T in Known]: number } = {
  received: 0,
  send: 1,
  sent: 2,
  delivered: 3,
  notice: 4,
  file: 5,
  fileEnded: 6,
  fileAnswered: 7,
  callStarted: 8,
  callEnded: 9,
  receivedPrivately: 10,
  sendPrivately: 11,
  peerJoined: 12,
  peerLeft: 13,
  peerRenamed: 14,
  topicSet: 15,
  titleSet: 16,
  moderated: 17,
  refused: 18,
  wantFriend: 64,
  unwantFriend: 65,
  readUpTo: 66,
  friendRequest: 67,
  mergeChat: 68,
  relayBot: 69,
  fact: 70,
  wish: 71,
  chatInvite: 72,
  answerInvite: 73,
  inviteJoined: 74,
  setting: 75,
  clearSetting: 76,
  device: 77,
  deviceGone: 78,
  newChat: 79,
  joinChat: 80,
  inviteToChat: 81,
  chatJoined: 82,
};

const TYPES = new Map(Object.entries(TAGS).map(([t, n]) => [n, t as Known]));

export function contentTag(c: Content): number {
  return c.type === "unknown" ? c.tag : TAGS[c.type];
}

/**
 * Get the event that a mark refers to. Marks say that a message was sent or
 * delivered, or that a file or call ended.
 */
export function refersTo(c: Content): EventId | null {
  switch (c.type) {
    case "sent":
    case "delivered":
      return c.intent;
    case "fileEnded":
    case "fileAnswered":
      return c.file;
    case "callEnded":
      return c.call;
    case "refused":
      return c.event;
    default:
      return null;
  }
}

const fields = MsgPack.array;
const key = (k: string): Uint8Array => MsgPack.bin(bytesOf(k));
const optKey = (k: string | null): Uint8Array => MsgPack.optOf(k, key);
const optStr = (s: string | null): Uint8Array => MsgPack.optOf(s, MsgPack.str);
const kindOf = (kind: MessageKind): Uint8Array => encodeEnum(MESSAGE_KINDS, kind);
const chatKind = (kind: ChatKind): Uint8Array => encodeEnum(CHAT_KINDS, kind);

function payload(c: Content): Uint8Array {
  switch (c.type) {
    case "received":
      return fields(optKey(c.from), MsgPack.str(c.sender), MsgPack.bin(c.message), kindOf(c.kind));
    case "send":
      return fields(MsgPack.str(c.sender), MsgPack.bin(c.message), kindOf(c.kind));
    case "sent":
    case "delivered":
      return key(c.intent);
    case "notice":
      return MsgPack.str(c.text);
    case "file":
      return fields(
        MsgPack.str(c.sender),
        MsgPack.optOf(c.fileId, MsgPack.bin),
        MsgPack.str(c.name),
        MsgPack.uint(c.size),
        MsgPack.bool(c.incoming),
        optKey(c.blob)
      );
    case "fileEnded":
      return fields(key(c.file), MsgPack.bool(c.ok), optKey(c.blob));
    case "fileAnswered":
      return fields(key(c.file), MsgPack.bool(c.accepted));
    case "callStarted":
      return fields(MsgPack.str(c.sender), MsgPack.bool(c.incoming), MsgPack.bool(c.video));
    case "callEnded":
      return fields(key(c.call), MsgPack.optOf(c.duration, MsgPack.uint), MsgPack.bool(c.declined));
    case "receivedPrivately":
      return fields(key(c.from), MsgPack.str(c.sender), MsgPack.bin(c.message), kindOf(c.kind));
    case "sendPrivately":
      return fields(key(c.to), MsgPack.str(c.sender), MsgPack.bin(c.message), kindOf(c.kind));
    case "peerJoined":
    case "peerLeft":
      return fields(key(c.peer), MsgPack.str(c.name));
    case "peerRenamed":
      return fields(key(c.peer), MsgPack.str(c.old), MsgPack.str(c.name));
    case "topicSet":
      return fields(optKey(c.by), MsgPack.str(c.name), MsgPack.str(c.topic));
    case "titleSet":
      return fields(optKey(c.by), MsgPack.str(c.name), MsgPack.str(c.title));
    case "moderated":
      return fields(
        optKey(c.by),
        MsgPack.str(c.name),
        optKey(c.peer),
        MsgPack.str(c.peerName),
        MsgPack.optOf(c.role, (r) => encodeEnum(ROLES, r))
      );
    case "refused":
      return fields(key(c.event), MsgPack.str(c.reason));
    case "wantFriend":
      return fields(key(c.pk), optStr(c.requestMessage), MsgPack.optOf(c.nospam, MsgPack.uint));
    case "unwantFriend":
      return key(c.pk);
    case "readUpTo":
      return fields(key(c.graph), key(c.event), MsgPack.uint(c.rank));
    case "friendRequest":
      return fields(key(c.pk), MsgPack.str(c.message));
    case "mergeChat":
      return fields(
        encodeChat(c.chat),
        key(c.bot),
        encodeChat(c.into),
        key(c.intoBot),
        MsgPack.bool(c.merged)
      );
    case "relayBot":
      return fields(encodeChat(c.chat), key(c.bot), MsgPack.bool(c.relays));
    case "fact":
    case "wish":
      return fields(encodeSubject(c.subject), encodeValue(c.value));
    case "chatInvite":
      return fields(key(c.from), chatKind(c.kind), MsgPack.str(c.name), MsgPack.bin(c.invite));
    case "answerInvite":
      return fields(key(c.invite), MsgPack.bool(c.join), optStr(c.password));
    case "inviteJoined":
      return fields(
        key(c.invite),
        MsgPack.optOf(c.chat, encodeChat),
        MsgPack.bool(c.needsPassword)
      );
    case "setting":
      return fields(encodeScope(c.scope), c.setting.encode());
    case "clearSetting":
      return fields(encodeScope(c.scope), MsgPack.uint(c.kind));
    case "device":
      return fields(key(c.pk), MsgPack.str(c.name));
    case "deviceGone":
      return key(c.pk);
    case "newChat":
      return fields(chatKind(c.kind), MsgPack.str(c.name), encodeEnum(PRIVACIES, c.privacy));
    case "joinChat":
      return fields(MsgPack.bin(c.chatId), optStr(c.password));
    case "inviteToChat":
      return fields(encodeChat(c.chat), key(c.friend));
    case "chatJoined":
      return fields(key(c.intent), MsgPack.optOf(c.chat, encodeChat));
    case "unknown":
      throw new Error("Unknown content is not written");
  }
}

/**
 * Encode content into `[tag, [fields]]` or `[tag, field]` for single-field variants.
 */
export function encodeContent(c: Content): Uint8Array {
  return MsgPack.array(MsgPack.uint(contentTag(c)), payload(c));
}

const anEventId = (r: Reader): EventId => eventId(r.key());
const aPublicKey = (r: Reader): PublicKey => publicKey(r.key());
const aString = (r: Reader): string => r.str();
const aBool = (r: Reader): boolean => r.bool();
const aBlob = (r: Reader): BlobId => blobId(r.key());
const aMessageKind = (r: Reader): MessageKind => (r.uint() === 1 ? "action" : "normal");

/** Read the content of a known tag. Return undefined if the content is unknown, e.g. a chat kind we don't know. */
function knownContent(f: Fields, tag: number): Content | undefined {
  const type = TYPES.get(tag);
  switch (type) {
    case undefined:
      return undefined;
    case "received":
      return f.struct((g) => ({
        type,
        from: g.optional(aPublicKey),
        sender: g.field(aString),
        message: g.field((r) => r.bin()),
        kind: g.field(aMessageKind),
      }));
    case "send":
      return f.struct((g) => ({
        type,
        sender: g.field(aString),
        message: g.field((r) => r.bin()),
        kind: g.field(aMessageKind),
      }));
    case "sent":
    case "delivered":
      return { type, intent: f.field(anEventId) };
    case "notice":
      return { type, text: f.field(aString) };
    case "file":
      return f.struct((g) => ({
        type,
        sender: g.field(aString),
        fileId: g.optional((r) => r.key()),
        name: g.field(aString),
        size: g.field((r) => r.uint()),
        incoming: g.field(aBool),
        blob: g.optional(aBlob),
      }));
    case "fileEnded":
      return f.struct((g) => ({
        type,
        file: g.field(anEventId),
        ok: g.field(aBool),
        blob: g.optional(aBlob),
      }));
    case "fileAnswered":
      return f.struct((g) => ({ type, file: g.field(anEventId), accepted: g.field(aBool) }));
    case "callStarted":
      return f.struct((g) => ({
        type,
        sender: g.field(aString),
        incoming: g.field(aBool),
        video: g.field(aBool),
      }));
    case "callEnded":
      return f.struct((g) => ({
        type,
        call: g.field(anEventId),
        duration: g.optional((r) => r.uint()),
        declined: g.laterFlag(),
      }));
    case "receivedPrivately":
      return f.struct((g) => ({
        type,
        from: g.field(aPublicKey),
        sender: g.field(aString),
        message: g.field((r) => r.bin()),
        kind: g.field(aMessageKind),
      }));
    case "sendPrivately":
      return f.struct((g) => ({
        type,
        to: g.field(aPublicKey),
        sender: g.field(aString),
        message: g.field((r) => r.bin()),
        kind: g.field(aMessageKind),
      }));
    case "peerJoined":
    case "peerLeft":
      return f.struct((g) => ({ type, peer: g.field(aPublicKey), name: g.field(aString) }));
    case "peerRenamed":
      return f.struct((g) => ({
        type,
        peer: g.field(aPublicKey),
        old: g.field(aString),
        name: g.field(aString),
      }));
    case "topicSet":
      return f.struct((g) => ({
        type,
        by: g.optional(aPublicKey),
        name: g.field(aString),
        topic: g.field(aString),
      }));
    case "titleSet":
      return f.struct((g) => ({
        type,
        by: g.optional(aPublicKey),
        name: g.field(aString),
        title: g.field(aString),
      }));
    // If the role is unknown, the content is unknown.
    case "moderated":
      return f.struct((g) => {
        const by = g.optional(aPublicKey);
        const name = g.field(aString);
        const peer = g.optional(aPublicKey);
        const peerName = g.field(aString);
        const role = g.optional((r) => ({ known: readEnum(r, ROLES) }));
        return role !== null && role.known === null
          ? undefined
          : { type, by, name, peer, peerName, role: role?.known ?? null };
      });
    case "refused":
      return f.struct((g) => ({ type, event: g.field(anEventId), reason: g.field(aString) }));
    case "wantFriend":
      return f.struct((g) => ({
        type,
        pk: g.field(aPublicKey),
        requestMessage: g.optional(aString),
        nospam: g.optional((r) => r.word32()),
      }));
    case "unwantFriend":
    case "deviceGone":
      return { type, pk: f.field(aPublicKey) };
    case "readUpTo":
      return f.struct((g) => ({
        type,
        graph: graphId(g.field((r) => r.key())),
        event: g.field(anEventId),
        rank: g.field((r) => r.uint()),
      }));
    case "friendRequest":
      return f.struct((g) => ({ type, pk: g.field(aPublicKey), message: g.field(aString) }));
    case "mergeChat":
      return f.struct((g) => ({
        type,
        chat: g.field(readChat),
        bot: g.field(aPublicKey),
        into: g.field(readChat),
        intoBot: g.field(aPublicKey),
        merged: g.field(aBool),
      }));
    case "relayBot":
      return f.struct((g) => ({
        type,
        chat: g.field(readChat),
        bot: g.field(aPublicKey),
        relays: g.field(aBool),
      }));
    case "fact":
    case "wish":
      return f.struct((g) => ({ type, subject: g.field(readSubject), value: g.field(readValue) }));
    // If the chat kind is unknown, the content is unknown.
    case "chatInvite":
      return f.struct((g) => {
        const from = g.field(aPublicKey);
        const kind = CHAT_KINDS[g.field((r) => r.uint())];
        const name = g.field(aString);
        const invite = g.field((r) => r.bin());
        return kind === undefined ? undefined : { type, from, kind, name, invite };
      });
    case "answerInvite":
      return f.struct((g) => ({
        type,
        invite: g.field(anEventId),
        join: g.field(aBool),
        password: g.optional(aString),
      }));
    case "inviteJoined":
      return f.struct((g) => ({
        type,
        invite: g.field(anEventId),
        chat: g.optional(readChat),
        needsPassword: g.laterFlag(),
      }));
    case "setting":
      return f.struct((g) => ({ type, scope: g.field(readScope), setting: g.field(Kept.read) }));
    case "clearSetting":
      return f.struct((g) => ({
        type,
        scope: g.field(readScope),
        kind: g.field((r) => r.word32()),
      }));
    case "device":
      return f.struct((g) => ({ type, pk: g.field(aPublicKey), name: g.field(aString) }));
    // If the kind or privacy is unknown, the content is unknown.
    case "newChat":
      return f.struct((g) => {
        const kind = CHAT_KINDS[g.field((r) => r.uint())];
        const name = g.field(aString);
        const privacy = PRIVACIES[g.field((r) => r.uint())];
        return kind === undefined || privacy === undefined
          ? undefined
          : { type, kind, name, privacy };
      });
    case "joinChat":
      return f.struct((g) => ({
        type,
        chatId: g.field((r) => r.key()),
        password: g.optional(aString),
      }));
    case "inviteToChat":
      return f.struct((g) => ({ type, chat: g.field(readChat), friend: g.field(aPublicKey) }));
    case "chatJoined":
      return f.struct((g) => ({ type, intent: g.field(anEventId), chat: g.optional(readChat) }));
  }
}

export function readContent(r: Reader): Content {
  return r.variant(knownContent, (tag) => ({ type: "unknown", tag }));
}

export interface Event {
  readonly graph: GraphId;
  readonly author: PublicKey;
  readonly parents: readonly EventId[];
  readonly rank: number;
  /** Unix epoch timestamp in milliseconds from the authoring device clock. */
  readonly time: number;
  readonly content: Content;
}

export const EVENT_VERSION = 3;

/** Encode as `[version, event]`. The hash of this encoding is the event ID. */
export function encodeEvent(e: Event): Uint8Array {
  return MsgPack.array(
    MsgPack.uint(EVENT_VERSION),
    MsgPack.array(
      key(e.graph),
      key(e.author),
      MsgPack.array(...e.parents.map(key)),
      MsgPack.uint(e.rank),
      MsgPack.sint(e.time),
      encodeContent(e.content)
    )
  );
}

/** Decode an event. Nothing may follow, because the ID is the hash of these bytes. */
export function decodeEvent(bytes: Uint8Array): Event {
  return MsgPack.decodeExact(bytes, (r) =>
    r.tuple((f) => {
      if (f.field((g) => g.uint()) !== EVENT_VERSION) f.fail("Unknown event version");
      return f.struct((g) => {
        const graph = graphId(g.field((x) => x.key()));
        const author = g.field(aPublicKey);
        const parents = g.field((x) => x.list(anEventId));
        const rank = g.field((x) => x.uint());
        const time = g.field((x) => x.sint());
        if (time < -MAX_TIME || time > MAX_TIME) g.fail("Time out of range");
        return { graph, author, parents, rank, time, content: g.field(readContent) };
      });
    })
  );
}
