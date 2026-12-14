import { bytesOf, graphId } from "./ids.ts";
import type { GraphId } from "./ids.ts";
import * as MsgPack from "./msgpack.ts";
import { DecodeError } from "./msgpack.ts";
import type { Fields, Reader } from "./msgpack.ts";

// Account and conversation settings. These are the same on all devices of an account.

/** The scope of a setting. Unknown scopes come from a newer version, and we don't apply them to anything. */
export type Scope =
  | { readonly type: "account" }
  | { readonly type: "conversation"; readonly graph: GraphId }
  | { readonly type: "unknown"; readonly tag: number };

/** Get a key for maps of scopes. The account sorts first, then conversations, then unknown scopes. */
export function scopeKey(s: Scope): string {
  switch (s.type) {
    case "account":
      return "0";
    case "conversation":
      return `1${s.graph}`;
    case "unknown":
      return `2${s.tag.toString().padStart(16, "0")}`;
  }
}

/**
 * Encode a bare tag for account scope or `[tag, graph]` for conversation scope.
 */
export function encodeScope(s: Scope): Uint8Array {
  switch (s.type) {
    case "account":
      return MsgPack.uint(0);
    case "conversation":
      return MsgPack.array(MsgPack.uint(1), MsgPack.bin(bytesOf(s.graph)));
    case "unknown":
      throw new Error("Unknown scopes are not written");
  }
}

export function readScope(r: Reader): Scope {
  return r.variant<Scope>(
    (f, tag) =>
      tag === 1 ? { type: "conversation", graph: graphId(f.field((g) => g.key())) } : undefined,
    (tag) => (tag === 0 ? { type: "account" } : { type: "unknown", tag })
  );
}

export const PICTURE_ENCODINGS = ["original", "qoi"] as const;
export type PictureEncoding = (typeof PICTURE_ENCODINGS)[number];

export type Setting =
  /**
   * No notifications until `until` (ms since the epoch), or forever if null.
   * If `mentions` is set, messages that mention the account still notify.
   */
  | { readonly type: "mute"; readonly until: number | null; readonly mentions: boolean }
  | { readonly type: "pictureFormat"; readonly format: PictureEncoding }
  /** A setting of an unknown kind, or one that doesn't decode. We pass these on unchanged but don't act on them. */
  | { readonly type: "unknown"; readonly kind: number };

/** The maximum encoded length of a setting. It's small because every device keeps all settings. */
export const MAX_SETTING = 1024;

/** The furthest time from the epoch in ms, either way. This is as far as ECMAScript and Dart dates go. */
export const MAX_TIME = 8640000000000000;

export function settingKind(s: Setting): number {
  switch (s.type) {
    case "mute":
      return 0;
    case "pictureFormat":
      return 1;
    case "unknown":
      return s.kind;
  }
}

function settingFields(s: Setting): Uint8Array {
  switch (s.type) {
    case "mute":
      return MsgPack.array(MsgPack.optOf(s.until, MsgPack.uint), MsgPack.bool(s.mentions));
    case "pictureFormat":
      return MsgPack.array(MsgPack.uint(PICTURE_ENCODINGS.indexOf(s.format)));
    case "unknown":
      throw new Error("Unknown settings are not written");
  }
}

function knownSetting(f: Fields, kind: number): Setting | undefined {
  switch (kind) {
    case 0: {
      const until = f.optional((r) => r.uint());
      const mentions = f.field((r) => r.bool());
      if (until !== null && until > MAX_TIME) f.fail("Not a time");
      return { type: "mute", until, mentions };
    }
    // We send pictures as they are if the format is unknown.
    case 1:
      return { type: "pictureFormat", format: f.field((r) => r.uint()) === 1 ? "qoi" : "original" };
    default:
      return undefined;
  }
}

/**
 * A setting with the bytes we read it from. We write the bytes back unchanged,
 * which keeps any fields we don't know.
 */
export class Kept {
  readonly value: Setting;
  readonly bytes: Uint8Array | null;

  constructor(value: Setting, bytes: Uint8Array | null = null) {
    this.value = value;
    this.bytes = bytes;
  }

  /**
   * Encode as `[kind, [fields]]`. The fields are an array even if there's only
   * one, so that every kind can gain fields later. If we have the original
   * bytes, we write those.
   */
  encode(): Uint8Array {
    return (
      this.bytes ?? MsgPack.array(MsgPack.uint(settingKind(this.value)), settingFields(this.value))
    );
  }

  /** Replace the setting. If the kind is the same, we keep the unknown fields at the end. */
  with(s: Setting): Kept {
    const fields = settingFields(s);
    let carried = fields;
    if (this.bytes !== null) {
      try {
        const [kind, old] = MsgPack.decodeExact(this.bytes, (r) =>
          r.tuple((f) => [f.field((g) => g.uint()), f.field((g) => g.raw())] as const)
        );
        if (kind === settingKind(s)) carried = MsgPack.carry(old, fields);
      } catch (e) {
        if (!(e instanceof DecodeError)) throw e;
      }
    }
    return new Kept(s, MsgPack.array(MsgPack.uint(settingKind(s)), carried));
  }

  static read(r: Reader): Kept {
    const bytes = r.raw();
    try {
      const value = MsgPack.decodeExact(bytes, (g) =>
        g.lenient<Setting>(knownSetting, (kind) => ({ type: "unknown", kind }))
      );
      return new Kept(value, bytes);
    } catch (e) {
      if (e instanceof DecodeError) return r.fail(e.message);
      throw e;
    }
  }
}
