import {
  FileControlError,
  FileKind,
  FileSendChunkError,
  FileSendError,
  type File,
  type Friend,
} from "js-toxcore-c";
import { sha256 } from "js-toxcore-c/sync";

import { fromHex, toHex } from "./hex.ts";
import type { Store } from "./store.ts";
import type { Files } from "./transfers.ts";

/** Other clients refuse bigger avatars too. */
const MAX_AVATAR = 64 * 1024;

/** An avatar coming from a friend. */
interface Fetch {
  readonly key: string;
  readonly hash: string;
  readonly size: number;
  readonly handle: number;
  done: number;
}

/**
 * Avatars of a profile and its friends. An avatar is a Tox file transfer of
 * the avatar kind with the SHA-256 of the image as file ID. We send our avatar
 * to each friend that comes online, and only take a friend's avatar if we
 * don't have that image yet. File names contain the start of the hash, so a
 * new avatar gets a new path.
 */
export class Avatars {
  readonly #store: Store;
  readonly #files: Files;
  readonly #dir: string;
  /** Called when the avatar of a friend changes. */
  readonly #changed: (key: string) => void;
  readonly #fetching = new Map<string, Fetch>();
  readonly #serving = new Map<string, { readonly key: string; readonly handle: number }>();

  constructor(store: Store, files: Files, dir: string, changed: (key: string) => void) {
    this.#store = store;
    this.#files = files;
    this.#dir = dir;
    this.#changed = changed;
  }

  /** The path of an avatar, or undefined if there's none. */
  path(key: string): string | undefined {
    const hash = this.#store.avatar(key);
    return hash === undefined ? undefined : this.#pathOf(key, hash);
  }

  /** Set or remove our avatar. `key` is our public key. */
  setOwn(key: string, png: Uint8Array | null, friends: readonly Friend[]): void {
    const old = this.path(key);
    if (png === null) {
      this.#store.setAvatar(key, undefined);
    } else {
      const hash = toHex(sha256(png));
      const handle = this.#files.openWrite(this.#pathOf(key, hash));
      this.#files.write(handle, 0, png);
      this.#files.close(handle);
      this.#store.setAvatar(key, hash);
    }
    if (old !== undefined && old !== this.path(key)) {
      this.#files.remove(old);
    }
    for (const friend of friends) {
      this.send(key, friend);
    }
  }

  /** Send the local avatar to a friend or signal no avatar. */
  send(key: string, friend: Friend): void {
    const hash = this.#store.avatar(key);
    const path = hash === undefined ? undefined : this.#pathOf(key, hash);
    const size = path === undefined ? 0 : this.#files.sizeOf(path);
    let file: File;
    try {
      file = friend.fileSend(
        FileKind.AVATAR,
        BigInt(Math.max(size, 0)),
        "avatar.png",
        hash === undefined ? undefined : fromHex(hash)
      );
    } catch (e) {
      if (e instanceof FileSendError) {
        return;
      }
      throw e;
    }
    if (path !== undefined && size > 0) {
      this.#serving.set(`${toHex(friend.publicKey)}/${file.number}`, {
        key,
        handle: this.#files.openRead(path),
      });
    }
  }

  /** Take a new avatar from a friend. Size 0 removes the avatar. */
  offered(file: File, size: number): void {
    const key = toHex(file.friend.publicKey);
    if (size === 0) {
      this.#control(file, "CANCEL");
      const old = this.path(key);
      if (old !== undefined) {
        this.#files.remove(old);
        this.#store.setAvatar(key, undefined);
        this.#changed(key);
      }
      return;
    }
    const hash = toHex(file.id);
    if (size > MAX_AVATAR || hash === this.#store.avatar(key)) {
      this.#control(file, "CANCEL");
      return;
    }
    const part = `${this.#pathOf(key, hash)}.part`;
    this.#files.remove(part);
    this.#fetching.set(fetchKey(file), {
      key,
      hash,
      size,
      handle: this.#files.openWrite(part),
      done: 0,
    });
    this.#control(file, "RESUME");
  }

  /** Whether a file is an avatar going either way. */
  owns(file: File): boolean {
    return this.#fetching.has(fetchKey(file)) || this.#serving.has(fetchKey(file));
  }

  chunk(file: File, position: number, data: Uint8Array): void {
    const fetch = this.#fetching.get(fetchKey(file));
    if (fetch === undefined) {
      return;
    }
    if (data.length > 0) {
      this.#files.write(fetch.handle, position, data);
      fetch.done = Math.max(fetch.done, position + data.length);
      return;
    }
    this.#fetching.delete(fetchKey(file));
    this.#files.close(fetch.handle);
    const part = `${this.#pathOf(fetch.key, fetch.hash)}.part`;
    if (fetch.done !== fetch.size) {
      this.#files.remove(part);
      return;
    }
    const old = this.path(fetch.key);
    this.#files.rename(part, this.#pathOf(fetch.key, fetch.hash));
    this.#store.setAvatar(fetch.key, fetch.hash);
    if (old !== undefined && old !== this.path(fetch.key)) {
      this.#files.remove(old);
    }
    this.#changed(fetch.key);
  }

  chunkRequest(file: File, position: number, length: number): void {
    const serving = this.#serving.get(fetchKey(file));
    if (serving === undefined) {
      return;
    }
    if (length === 0) {
      this.#serving.delete(fetchKey(file));
      this.#files.close(serving.handle);
      return;
    }
    try {
      file.sendChunk(BigInt(position), this.#files.read(serving.handle, position, length));
    } catch (e) {
      if (!(e instanceof FileSendChunkError)) {
        throw e;
      }
    }
  }

  /** Stop a cancelled avatar transfer, or all of them with a friend that went offline. */
  stop(friendKey: string, file?: File): void {
    for (const [k, fetch] of this.#fetching) {
      if (k.startsWith(`${friendKey}/`) && (file === undefined || k === fetchKey(file))) {
        this.#fetching.delete(k);
        this.#files.close(fetch.handle);
        this.#files.remove(`${this.#pathOf(fetch.key, fetch.hash)}.part`);
      }
    }
    for (const [k, serving] of this.#serving) {
      if (k.startsWith(`${friendKey}/`) && (file === undefined || k === fetchKey(file))) {
        this.#serving.delete(k);
        this.#files.close(serving.handle);
      }
    }
  }

  #pathOf(key: string, hash: string): string {
    return `${this.#dir}/${key}-${hash.slice(0, 16)}.png`;
  }

  #control(file: File, control: "RESUME" | "CANCEL"): void {
    try {
      file.control(control);
    } catch (e) {
      if (!(e instanceof FileControlError)) {
        throw e;
      }
    }
  }
}

function fetchKey(file: File): string {
  return `${toHex(file.friend.publicKey)}/${file.number}`;
}
