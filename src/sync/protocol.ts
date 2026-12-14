import { encodeSubject, encodeValue, readSubject, readValue } from "./fact.ts";
import type { Fact } from "./fact.ts";
import { blobId, bytesOf, eventId, graphId, hex, publicKey, sha256 } from "./ids.ts";
import type { BlobId, EventId, GraphId, PublicKey } from "./ids.ts";
import * as MsgPack from "./msgpack.ts";
import type { Fields, Reader } from "./msgpack.ts";

declare const brand: unique symbol;

/** The SHA-256 of the sorted heads of a graph. Two devices with the same heads have the same digest. */
export type HeadsDigest = string & { readonly [brand]: "HeadsDigest" };

export function headsDigest(heads: readonly EventId[]): HeadsDigest {
  return hex(sha256(MsgPack.concat([...heads].sort().map(bytesOf)))) as HeadsDigest;
}

export type CallAction =
  /**
   * Answer or place the call, with or without video. The home calls this
   * device once it's connected.
   */
  | { readonly type: "connect"; readonly video: boolean }
  /** End an active call or decline a ringing call. */
  | { readonly type: "hangUp" };

/** Messages of a sync session. */
export type SessionMessage =
  | { readonly type: "hello"; readonly version: number; readonly features: bigint }
  | { readonly type: "summary"; readonly graphs: readonly (readonly [GraphId, HeadsDigest])[] }
  | { readonly type: "heads"; readonly graph: GraphId; readonly heads: readonly EventId[] }
  | { readonly type: "want"; readonly ids: readonly EventId[] }
  /** Raw encoded event bytes. */
  | { readonly type: "events"; readonly events: readonly Uint8Array[] }
  /** A request for at most `limit` ancestors of the `before` events, newest first. */
  | {
      readonly type: "history";
      readonly graph: GraphId;
      readonly before: readonly EventId[];
      readonly limit: number;
    }
  | { readonly type: "wantBlob"; readonly blob: BlobId }
  | { readonly type: "noBlob"; readonly blob: BlobId }
  /** Live facts, which aren't stored. If `all` is set, this is all of them. */
  | { readonly type: "facts"; readonly facts: readonly Fact[]; readonly all: boolean }
  /** Device call action targeting the call with `friend`. */
  | { readonly type: "call"; readonly friend: PublicKey; readonly action: CallAction };

export const PROTOCOL_VERSION = 1;

/**
 * Feature bit in `hello`. Preserve unknown bits for forward compatibility with newer devices.
 */
export const ACCOUNT_SYNC = 1n;

/**
 * Feature bit in the `hello` of a home. Such a home answers device events that
 * it can't carry out with `refused`. Older homes drop these events, along with
 * every later event from that device.
 */
export const REFUSALS = 2n;

export const HELLO: SessionMessage = {
  type: "hello",
  version: PROTOCOL_VERSION,
  features: ACCOUNT_SYNC,
};

/** The `hello` that a home sends. */
export const HOME_HELLO: SessionMessage = {
  type: "hello",
  version: PROTOCOL_VERSION,
  features: ACCOUNT_SYNC | REFUSALS,
};

export function syncsAccounts(features: bigint): boolean {
  return (features & ACCOUNT_SYNC) !== 0n;
}

export function refuses(features: bigint): boolean {
  return (features & REFUSALS) !== 0n;
}

const key = (k: string): Uint8Array => MsgPack.bin(bytesOf(k));
const ids = (list: readonly EventId[]): Uint8Array => MsgPack.array(...list.map(key));
const tagged = (tag: number, payload: Uint8Array): Uint8Array =>
  MsgPack.array(MsgPack.uint(tag), payload);

/**
 * Encode a message into `[tag, [fields]]` or `[tag, field]` for single-field messages.
 */
export function encodeMessage(m: SessionMessage): Uint8Array {
  switch (m.type) {
    case "hello":
      return tagged(0, MsgPack.array(MsgPack.uint(m.version), MsgPack.uint(m.features)));
    case "summary":
      return tagged(1, MsgPack.array(...m.graphs.map(([g, d]) => MsgPack.array(key(g), key(d)))));
    case "heads":
      return tagged(2, MsgPack.array(key(m.graph), ids(m.heads)));
    case "want":
      return tagged(3, ids(m.ids));
    case "events":
      return tagged(4, MsgPack.array(...m.events.map(MsgPack.bin)));
    case "history":
      return tagged(5, MsgPack.array(key(m.graph), ids(m.before), MsgPack.uint(m.limit)));
    case "wantBlob":
      return tagged(6, key(m.blob));
    case "noBlob":
      return tagged(7, key(m.blob));
    case "facts":
      return tagged(
        8,
        MsgPack.array(
          MsgPack.array(
            ...m.facts.map(([s, v]) => MsgPack.array(encodeSubject(s), encodeValue(v)))
          ),
          MsgPack.bool(m.all)
        )
      );
    case "call":
      return tagged(
        9,
        MsgPack.array(
          key(m.friend),
          m.action.type === "connect"
            ? MsgPack.array(MsgPack.uint(0), MsgPack.bool(m.action.video))
            : MsgPack.uint(1)
        )
      );
  }
}

const eventIds = (r: Reader): EventId[] => r.list((x) => eventId(x.key()));

function readCallAction(r: Reader): CallAction | null {
  return r.variant<CallAction | null>(
    (f, tag) => (tag === 0 ? { type: "connect", video: f.field((g) => g.bool()) } : undefined),
    (tag) => (tag === 1 ? { type: "hangUp" } : null)
  );
}

/** Read a message of a known tag. A message is null if this version ignores it. */
function knownMessage(f: Fields, tag: number): { message: SessionMessage | null } | undefined {
  const message = ((): SessionMessage | null | undefined => {
    switch (tag) {
      case 0:
        return f.struct((g) => ({
          type: "hello",
          version: g.field((r) => r.uint()),
          features: g.field((r) => r.uint64()),
        }));
      case 1:
        return {
          type: "summary",
          graphs: f.field((r) =>
            r.list((x) =>
              x.tuple(
                (g) =>
                  [
                    graphId(g.field((y) => y.key())),
                    hex(g.field((y) => y.key())) as HeadsDigest,
                  ] as const
              )
            )
          ),
        };
      case 2:
        return f.struct((g) => ({
          type: "heads",
          graph: graphId(g.field((r) => r.key())),
          heads: g.field(eventIds),
        }));
      case 3:
        return { type: "want", ids: f.field(eventIds) };
      case 4:
        return { type: "events", events: f.field((r) => r.list((x) => x.bin())) };
      case 5:
        return f.struct((g) => ({
          type: "history",
          graph: graphId(g.field((r) => r.key())),
          before: g.field(eventIds),
          limit: g.field((r) => r.uint()),
        }));
      case 6:
        return { type: "wantBlob", blob: blobId(f.field((r) => r.key())) };
      case 7:
        return { type: "noBlob", blob: blobId(f.field((r) => r.key())) };
      case 8:
        return f.struct((g) => ({
          type: "facts",
          facts: g.field((r) =>
            r.list((x) => x.tuple((h): Fact => [h.field(readSubject), h.field(readValue)]))
          ),
          all: g.field((r) => r.bool()),
        }));
      case 9:
        return f.struct((g) => {
          const friend = publicKey(g.field((r) => r.key()));
          const action = g.field(readCallAction);
          return action === null ? null : { type: "call", friend, action };
        });
      default:
        return undefined;
    }
  })();
  return message === undefined ? undefined : { message };
}

/** Decode a message. Return null for a message this version doesn't know. */
export function decodeMessage(bytes: Uint8Array): SessionMessage | null {
  return MsgPack.decodeExact(bytes, (r) => r.variant(knownMessage, () => ({ message: null })))
    .message;
}
