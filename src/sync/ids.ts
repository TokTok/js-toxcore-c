import { sha256 as hash } from "@noble/hashes/sha2.js";

import * as MsgPack from "./msgpack.ts";
import type { Reader } from "./msgpack.ts";

// Store 32-byte IDs and keys as lowercase hex strings. Fixed-length hex strings
// sort identically to raw bytes and work directly as map keys.

declare const brand: unique symbol;

type Hex<B extends string> = string & { readonly [brand]: B };

/** The key of an account, friend, device or peer. */
export type PublicKey = Hex<"PublicKey">;

/** SHA-256 hash of the raw event bytes. */
export type EventId = Hex<"EventId">;

export type GraphId = Hex<"GraphId">;

/** SHA-256 hash of file bytes. */
export type BlobId = Hex<"BlobId">;

export function hex(bytes: Uint8Array): string {
  let out = "";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return out;
}

/** Parse hex in either case. Return null if it isn't hex. */
export function fromHex(text: string): Uint8Array | null {
  if (text.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(text)) return null;
  const out = new Uint8Array(text.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(text.slice(2 * i, 2 * i + 2), 16);
  return out;
}

/** Get the bytes of an ID or key. */
export function bytesOf(id: string): Uint8Array {
  return fromHex(id) ?? new Uint8Array();
}

export function sha256(bytes: Uint8Array): Uint8Array {
  return hash(bytes);
}

export function publicKey(bytes: Uint8Array): PublicKey {
  return hex(bytes) as PublicKey;
}

export function eventId(bytes: Uint8Array): EventId {
  return hex(bytes) as EventId;
}

export function graphId(bytes: Uint8Array): GraphId {
  return hex(bytes) as GraphId;
}

export function blobId(bytes: Uint8Array): BlobId {
  return hex(bytes) as BlobId;
}

/** Get the ID of an event from its bytes. */
export function idOf(event: Uint8Array): EventId {
  return eventId(sha256(event));
}

/** Get the blob ID of a file. */
export function blobOf(file: Uint8Array): BlobId {
  return blobId(sha256(file));
}

/** Work out the blob ID of a file read in parts. */
export class BlobHasher {
  readonly #hash = hash.create();

  update(part: Uint8Array): void {
    this.#hash.update(part);
  }

  digest(): BlobId {
    return blobId(this.#hash.digest());
  }
}

/** Compare strings by code unit. For IDs, this compares their bytes. */
export function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export type ChatKind = "group" | "conference";

export const CHAT_KINDS: readonly ChatKind[] = ["group", "conference"];

/** A group or conference. `id` is its chat ID in hex. */
export interface ChatId {
  readonly kind: ChatKind;
  readonly id: string;
}

/** Get a key for maps of chats. Groups sort before conferences. Chats of one kind sort by ID. */
export function chatKey(chat: ChatId): string {
  return `${CHAT_KINDS.indexOf(chat.kind)}${chat.id}`;
}

export function sameChat(a: ChatId, b: ChatId): boolean {
  return a.kind === b.kind && a.id === b.id;
}

/** Encode as `[kind, id]`: 0 for groups, 1 for conferences. */
export function encodeChat(chat: ChatId): Uint8Array {
  return MsgPack.array(MsgPack.uint(CHAT_KINDS.indexOf(chat.kind)), MsgPack.bin(bytesOf(chat.id)));
}

export function readChat(r: Reader): ChatId {
  return r.variant<ChatId>(
    (f, tag) => {
      const kind = CHAT_KINDS[tag];
      return kind === undefined ? undefined : { kind, id: hex(f.field((g) => g.key())) };
    },
    () => r.fail("Unknown chat kind")
  );
}

function graphOf(...parts: Uint8Array[]): GraphId {
  return graphId(sha256(MsgPack.concat(parts)));
}

export function accountGraph(account: PublicKey): GraphId {
  return graphOf(MsgPack.utf8("account"), bytesOf(account));
}

export function friendGraph(account: PublicKey, friend: PublicKey): GraphId {
  return graphOf(MsgPack.utf8("friend"), bytesOf(account), bytesOf(friend));
}

export function chatGraph(chat: ChatId): GraphId {
  return graphOf(MsgPack.utf8(chat.kind), bytesOf(chat.id));
}
