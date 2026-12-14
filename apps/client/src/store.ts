import type { ToxOptions } from "js-toxcore-c";

import type { Node } from "./node.ts";

/** The part of MMKV that the store uses. */
export interface Storage {
  set(key: string, value: string | number | ArrayBuffer): void;
  getString(key: string): string | undefined;
  getNumber(key: string): number | undefined;
  getBuffer(key: string): ArrayBuffer | undefined;
  remove(key: string): boolean;
  getAllKeys(): string[];
}

export type FileState =
  /** It came, and waits for the user to accept it. */
  | "offered"
  | "going"
  /** It stopped with the connection, and goes on when the friend is back. */
  | "paused"
  | "done"
  /** Transfer cancelled or rejected. */
  | "stopped";

/** A file in a chat. */
export interface FileInfo {
  readonly size: number;
  readonly state: FileState;
  /** How many bytes went through. */
  readonly done: number;
  readonly path?: string;
  /** The Tox file ID in hex. Transfers resume with the same ID. */
  readonly id?: string;
}

export type CallOutcome = "answered" | "missed" | "declined";

/** A call in a chat. The message's `outgoing` says who called. */
export interface CallNote {
  readonly video: boolean;
  readonly outcome: CallOutcome;
  /** 0 for calls that weren't answered. */
  readonly seconds: number;
}

/**
 * Notifications are muted until `until` (ms since the epoch), or until the
 * user unmutes if it's null. With `mentions`, group messages that name us or
 * are only for us still notify.
 */
export interface Mute {
  readonly until: number | null;
  readonly mentions: boolean;
}

/** Whether a mute is set and hasn't run out. */
export function muted(mute: Mute | null, now: number): boolean {
  return mute !== null && (mute.until === null || mute.until > now);
}

/** The author and text of a message being answered. */
export interface Reply {
  readonly name: string;
  readonly text: string;
}

/** The recipient of a private message in a group. */
export interface Recipient {
  /** The public key in hex. */
  readonly key: string;
  readonly name: string;
}

/** Unsent text in a chat. */
export interface Draft {
  readonly text: string;
  readonly reply?: Reply;
  /** The recipient of a private draft in a group. Without one, it goes to everyone. */
  readonly to?: Recipient;
}

/** A chat message as we keep it. */
export interface Message {
  /** Unique within the chat. */
  readonly id: string;
  /** The position of the message in the chat, starting at 0. */
  readonly index: number;
  /** The send or receive time in milliseconds since the epoch. */
  readonly time: number;
  readonly outgoing: boolean;
  /** Sent with /me. */
  readonly action: boolean;
  readonly text: string;
  /**
   * True if the friend received the message or toxcore accepted a group
   * message. Incoming messages are always delivered.
   */
  readonly delivered: boolean;
  /** The sender name, for group messages. */
  readonly author?: string;
  /** The public key of the sender in hex, for group messages. */
  readonly authorKey?: string;
  /** A private group message. */
  readonly private?: boolean;
  /** The recipient of an outgoing private message. */
  readonly to?: Recipient;
  /** Whether the home sent this message for a linked profile. */
  readonly sent?: boolean;
  /** Error message from the home when sending fails on a linked profile. */
  readonly failed?: string;
  /** File metadata for file messages. The message text stores the filename. */
  readonly file?: FileInfo;
  readonly call?: CallNote;
}

/** The network options of a profile. */
export interface Settings {
  readonly udp: boolean;
  readonly ipv6: boolean;
  readonly localDiscovery: boolean;
  /** Keep running while the app is closed. */
  readonly stayConnected: boolean;
  /** Accept files up to this size automatically. 0 means never. */
  readonly acceptFiles: number;
  readonly proxy: Proxy | null;
  /** Bootstrap from these nodes too. */
  readonly nodes: readonly Node[];
}

/** A proxy that all Tox traffic goes through. */
export interface Proxy {
  readonly type: "HTTP" | "SOCKS5";
  readonly host: string;
  readonly port: number;
}

export const defaultSettings: Settings = {
  udp: true,
  ipv6: true,
  localDiscovery: true,
  stayConnected: true,
  acceptFiles: 0,
  proxy: null,
  nodes: [],
};

/** Whether new settings need a new Tox. */
export function networkChanged(a: Settings, b: Settings): boolean {
  return (
    a.udp !== b.udp ||
    a.ipv6 !== b.ipv6 ||
    a.localDiscovery !== b.localDiscovery ||
    JSON.stringify(a.proxy) !== JSON.stringify(b.proxy) ||
    JSON.stringify(a.nodes) !== JSON.stringify(b.nodes)
  );
}

/** The options of a new Tox for the settings. */
export function toxOptions(settings: Settings): ToxOptions {
  return {
    udpEnabled: settings.udp,
    ipv6Enabled: settings.ipv6,
    localDiscoveryEnabled: settings.localDiscovery,
    ...(settings.proxy === null ? {} : { proxy: settings.proxy }),
  };
}

export interface Invite {
  /** Older invites have no kind: they are groups. */
  readonly kind?: "group" | "conference";
  /** The public key of the friend, in hex. */
  readonly friend: string;
  readonly groupName: string;
  /** The invite data in hex. */
  readonly data: string;
  readonly time: number;
}

/** Format version for stored events. */
const EVENTS_FORMAT = 1;

/** The link of a linked profile to the home of its account. */
export interface Link {
  /** Account Tox address encoded in hex. */
  readonly home: string;
  /** Pairing code cleared once the home accepts the link. */
  readonly code: string | null;
  /** When we linked, in ms since the epoch. Older messages were for the other devices. */
  readonly since: number;
}

/** A friend request we haven't answered. */
export interface Request {
  /** The public key in hex. */
  readonly publicKey: string;
  readonly message: string;
  readonly time: number;
}

/**
 * The profile and chats in key-value storage. A chat's key is the friend's
 * public key or the group's chat ID, in hex. Its messages are under their own
 * keys, so adding one writes only that one:
 *
 * - `profile`: the Tox savedata.
 * - `requests`: the friend requests, in JSON.
 * - `invites`: the group invites, in JSON.
 * - `settings`: the settings, in JSON.
 * - `chat.KEY.count`: the number of messages in the chat.
 * - `chat.KEY.N`: message N, in JSON.
 * - `chat.KEY.pending`: the outgoing messages without a receipt, in JSON.
 * - `chat.KEY.files`: the files that haven't ended, in JSON.
 * - `chat.KEY.unread`: the number of messages we haven't seen.
 * - `chat.KEY.nickname`: our name for the friend, if we gave one.
 * - `chat.KEY.draft`: the unsent text, in JSON.
 * - `chat.KEY.mute`: how the chat's notifications are muted, in JSON.
 * - `chat.KEY.ignored`: the peers we ignore in a group, in JSON.
 * - `chat.KEY.hideAfterZero`: 1 to hide text after a zero byte.
 * - `avatar.KEY`: the SHA-256 of the avatar of a friend, or ours by our key.
 *
 * A linked profile keeps the events of its account instead of chats:
 *
 * - `link`: the link to the home, in JSON.
 * - `event.ID`: the event with that ID.
 * - `events.format`: how the events are written.
 */
export class Store {
  readonly #storage: Storage;

  constructor(storage: Storage) {
    this.#storage = storage;
    // Older linked profile events use a different ID format. Drop local events
    // so the home can resend them.
    if (this.link !== undefined && storage.getNumber("events.format") !== EVENTS_FORMAT) {
      for (const key of storage.getAllKeys()) {
        if (key.startsWith("event.")) {
          storage.remove(key);
        }
      }
      storage.set("events.format", EVENTS_FORMAT);
    }
  }

  /** Get the Tox savedata. Returns `undefined` before the first save. */
  get profile(): Uint8Array | undefined {
    const buffer = this.#storage.getBuffer("profile");
    return buffer === undefined ? undefined : new Uint8Array(buffer);
  }

  saveProfile(savedata: Uint8Array): void {
    this.#storage.set("profile", savedata.slice().buffer);
  }

  get link(): Link | undefined {
    return this.#json("link");
  }

  saveLink(link: Link): void {
    this.#storage.set("link", JSON.stringify(link));
  }

  /** Get the bytes of every stored event. */
  events(): Uint8Array[] {
    return this.#storage.getAllKeys().flatMap((key) => {
      const buffer = key.startsWith("event.") ? this.#storage.getBuffer(key) : undefined;
      return buffer === undefined ? [] : [new Uint8Array(buffer)];
    });
  }

  addEvent(id: string, bytes: Uint8Array): void {
    this.#storage.set(`event.${id}`, bytes.slice().buffer);
  }

  get settings(): Settings {
    return { ...defaultSettings, ...this.#json<Partial<Settings>>("settings") };
  }

  saveSettings(settings: Settings): void {
    this.#storage.set("settings", JSON.stringify(settings));
  }

  get invites(): Invite[] {
    return this.#json("invites") ?? [];
  }

  saveInvites(invites: readonly Invite[]): void {
    this.#storage.set("invites", JSON.stringify(invites));
  }

  get requests(): Request[] {
    return this.#json("requests") ?? [];
  }

  saveRequests(requests: readonly Request[]): void {
    this.#storage.set("requests", JSON.stringify(requests));
  }

  count(chat: string): number {
    return this.#storage.getNumber(`chat.${chat}.count`) ?? 0;
  }

  message(chat: string, index: number): Message | undefined {
    const message = this.#json<Omit<Message, "id">>(`chat.${chat}.${index}`);
    return message === undefined ? undefined : { ...message, id: String(index) };
  }

  /** Get up to `count` messages before index `end`, oldest first. */
  messages(chat: string, end: number, count: number): Message[] {
    const messages: Message[] = [];
    for (let index = Math.max(0, end - count); index < end; index++) {
      const message = this.message(chat, index);
      if (message !== undefined) {
        messages.push(message);
      }
    }
    return messages;
  }

  /**
   * Add a message at the end of a chat. Outgoing ones are pending until
   * delivered, except files.
   */
  add(chat: string, message: Omit<Message, "index" | "id">): Message {
    const index = this.count(chat);
    const added = { ...message, index, id: String(index) };
    this.#put(chat, added);
    this.#storage.set(`chat.${chat}.count`, index + 1);
    if (!added.delivered && added.file === undefined && added.call === undefined) {
      this.#storage.set(
        `chat.${chat}.pending`,
        JSON.stringify([...this.pending(chat), added.index])
      );
    }
    return added;
  }

  /** The indexes of the outgoing messages that wait for a receipt, oldest first. */
  pending(chat: string): number[] {
    return this.#json(`chat.${chat}.pending`) ?? [];
  }

  /** Mark a message delivered, and return it with the change. */
  delivered(chat: string, index: number): Message | undefined {
    const message = this.message(chat, index);
    if (message === undefined || message.delivered) {
      return undefined;
    }
    const delivered = { ...message, delivered: true };
    this.#put(chat, delivered);
    this.#storage.set(
      `chat.${chat}.pending`,
      JSON.stringify(this.pending(chat).filter((i) => i !== index))
    );
    return delivered;
  }

  /** Change the file of a message, and return the message with the change. */
  setFile(chat: string, index: number, file: FileInfo): Message | undefined {
    const message = this.message(chat, index);
    if (message === undefined) {
      return undefined;
    }
    const changed = { ...message, file };
    this.#put(chat, changed);
    return changed;
  }

  /** The indexes of the files that haven't ended, oldest first. */
  files(chat: string): number[] {
    return this.#json(`chat.${chat}.files`) ?? [];
  }

  setFiles(chat: string, files: readonly number[]): void {
    this.#storage.set(`chat.${chat}.files`, JSON.stringify(files));
  }

  draft(chat: string): Draft {
    return this.#json(`chat.${chat}.draft`) ?? { text: "" };
  }

  setDraft(chat: string, draft: Draft): void {
    if (draft.text === "" && draft.reply === undefined && draft.to === undefined) {
      this.#storage.remove(`chat.${chat}.draft`);
    } else {
      this.#storage.set(`chat.${chat}.draft`, JSON.stringify(draft));
    }
  }

  mute(chat: string): Mute | null {
    return this.#json(`chat.${chat}.mute`) ?? null;
  }

  setMute(chat: string, mute: Mute | null): void {
    if (mute === null) {
      this.#storage.remove(`chat.${chat}.mute`);
    } else {
      this.#storage.set(`chat.${chat}.mute`, JSON.stringify(mute));
    }
  }

  /** The public keys of the peers we ignore in a group. */
  ignored(chat: string): string[] {
    return this.#json(`chat.${chat}.ignored`) ?? [];
  }

  setIgnored(chat: string, keys: readonly string[]): void {
    this.#storage.set(`chat.${chat}.ignored`, JSON.stringify(keys));
  }

  /** Get the avatar hash of a key in hex. */
  avatar(key: string): string | undefined {
    return this.#storage.getString(`avatar.${key}`);
  }

  setAvatar(key: string, hash: string | undefined): void {
    if (hash === undefined) {
      this.#storage.remove(`avatar.${key}`);
    } else {
      this.#storage.set(`avatar.${key}`, hash);
    }
  }

  unread(chat: string): number {
    return this.#storage.getNumber(`chat.${chat}.unread`) ?? 0;
  }

  setUnread(chat: string, unread: number): void {
    this.#storage.set(`chat.${chat}.unread`, unread);
  }

  nickname(chat: string): string {
    return this.#storage.getString(`chat.${chat}.nickname`) ?? "";
  }

  setNickname(chat: string, nickname: string): void {
    if (nickname === "") {
      this.#storage.remove(`chat.${chat}.nickname`);
    } else {
      this.#storage.set(`chat.${chat}.nickname`, nickname);
    }
  }

  hideAfterZero(chat: string): boolean {
    return this.#storage.getNumber(`chat.${chat}.hideAfterZero`) === 1;
  }

  setHideAfterZero(chat: string, hide: boolean): void {
    if (hide) {
      this.#storage.set(`chat.${chat}.hideAfterZero`, 1);
    } else {
      this.#storage.remove(`chat.${chat}.hideAfterZero`);
    }
  }

  /** Delete all messages of a chat. */
  forget(chat: string): void {
    const count = this.count(chat);
    for (let index = 0; index < count; index++) {
      this.#storage.remove(`chat.${chat}.${index}`);
    }
    for (const key of [
      "count",
      "pending",
      "unread",
      "nickname",
      "files",
      "draft",
      "mute",
      "ignored",
      "hideAfterZero",
    ]) {
      this.#storage.remove(`chat.${chat}.${key}`);
    }
  }

  #put(chat: string, message: Message): void {
    const { id: _, ...kept } = message;
    this.#storage.set(`chat.${chat}.${message.index}`, JSON.stringify(kept));
  }

  #json<T>(key: string): T | undefined {
    const json = this.#storage.getString(key);
    return json === undefined ? undefined : (JSON.parse(json) as T);
  }
}
