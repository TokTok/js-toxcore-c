import {
  FileControlError,
  FileSendChunkError,
  FileSendError,
  type File,
  type Friend,
} from "js-toxcore-c";
import { BlobHasher, bytesOf, Frame, type BlobId } from "js-toxcore-c/sync";

import { toHex } from "./hex.ts";
import type { Files } from "./transfers.ts";

/** Tox file transfers of this kind carry blobs. */
export const BLOB_KIND = Frame.PACKET_ID;

/** The size of the parts we hash a file in. */
const PART = 1 << 16;

/** Compute the blob ID and size of a file. */
export function hashFile(files: Files, uri: string): { blob: BlobId; size: number } {
  const hasher = new BlobHasher();
  const handle = files.openRead(uri);
  let size = 0;
  try {
    for (;;) {
      const part = files.read(handle, size, PART);
      if (part.length === 0) {
        break;
      }
      hasher.update(part);
      size += part.length;
    }
  } finally {
    files.close(handle);
  }
  return { blob: hasher.digest(), size };
}

/** Copy a file to a path. */
export function copyFile(files: Files, from: string, to: string): void {
  const source = files.openRead(from);
  const target = files.openWrite(to);
  try {
    for (let at = 0; ;) {
      const part = files.read(source, at, PART);
      if (part.length === 0) {
        break;
      }
      files.write(target, at, part);
      at += part.length;
    }
  } finally {
    files.close(source);
    files.close(target);
  }
}

interface Fetch {
  readonly blob: BlobId;
  readonly size: number;
  readonly handle: number;
  done: number;
}

/**
 * Blob transfers with the home. A blob is a Tox file transfer of a special
 * kind with the blob ID as file ID. We only take blobs we asked for, and only
 * keep a blob if its SHA-256 is the blob ID. Blobs are stored in `dir`, named by
 * blob ID. The home is the only friend, so the toxcore file number is enough
 * to tell transfers apart.
 */
export class Blobs {
  readonly #files: Files;
  readonly #dir: string;
  /** Blobs we asked for and haven't received yet. */
  readonly #wanted = new Set<BlobId>();
  readonly #fetching = new Map<number, Fetch>();
  readonly #serving = new Map<number, number>();

  constructor(files: Files, dir: string) {
    this.#files = files;
    this.#dir = dir;
  }

  /** Get the path of a blob, which is there once it has arrived. */
  path(blob: BlobId): string {
    return `${this.#dir}/${blob}`;
  }

  here(blob: BlobId): boolean {
    return this.#files.sizeOf(this.path(blob)) >= 0;
  }

  /** Remember that we asked for a blob. Return false if we have it or asked for it already. */
  want(blob: BlobId): boolean {
    if (this.here(blob) || this.#wanted.has(blob)) {
      return false;
    }
    this.#wanted.add(blob);
    return true;
  }

  /** Forget a blob request the home can't serve. */
  notThere(blob: BlobId): void {
    this.#wanted.delete(blob);
  }

  /** Get the number of bytes of a blob received so far, or null if we're not fetching it. */
  progress(blob: BlobId): number | null {
    for (const fetch of this.#fetching.values()) {
      if (fetch.blob === blob) {
        return fetch.done;
      }
    }
    return this.#wanted.has(blob) ? 0 : null;
  }

  /** Store a copy of a local file as a blob. */
  keep(uri: string): { blob: BlobId; size: number } {
    const kept = hashFile(this.#files, uri);
    if (!this.here(kept.blob)) {
      const part = `${this.path(kept.blob)}.part`;
      copyFile(this.#files, uri, part);
      this.#files.rename(part, this.path(kept.blob));
    }
    return kept;
  }

  /** Accept a file transfer if it's a blob that we asked for. Return false if it isn't a blob. */
  offered(file: File, kind: number, size: number): boolean {
    if (kind !== BLOB_KIND) {
      return false;
    }
    let blob: BlobId;
    try {
      blob = toHex(file.id).toLowerCase() as BlobId;
    } catch {
      // The home cancelled the offer or went offline. There's nothing to take.
      return true;
    }
    if (!this.#wanted.has(blob) || this.here(blob) || size < 0) {
      this.#control(file, "CANCEL");
      return true;
    }
    const part = `${this.path(blob)}.part`;
    this.#files.remove(part);
    this.#fetching.set(file.number, { blob, size, handle: this.#files.openWrite(part), done: 0 });
    if (!this.#control(file, "RESUME")) {
      this.#drop(file.number);
    }
    return true;
  }

  isChunk(file: File): boolean {
    return this.#fetching.has(file.number);
  }

  /**
   * Write a chunk of a blob. After the last chunk, return the blob and whether
   * it arrived complete and correct.
   */
  chunk(file: File, position: number, data: Uint8Array): { blob: BlobId; ok: boolean } | null {
    const fetch = this.#fetching.get(file.number);
    if (fetch === undefined) {
      return null;
    }
    if (data.length > 0) {
      this.#files.write(fetch.handle, position, data);
      fetch.done = Math.max(fetch.done, position + data.length);
      return null;
    }
    this.#fetching.delete(file.number);
    this.#files.close(fetch.handle);
    this.#wanted.delete(fetch.blob);
    const part = `${this.path(fetch.blob)}.part`;
    // Keep the blob only if it has the size and hash that we asked for.
    // Otherwise, it counts as missing.
    const ok = fetch.done === fetch.size && hashFile(this.#files, part).blob === fetch.blob;
    if (ok) {
      this.#files.rename(part, this.path(fetch.blob));
    } else {
      this.#files.remove(part);
    }
    return { blob: fetch.blob, ok };
  }

  /** Handle a cancelled transfer. Return the blob that we were fetching, if any. */
  cancelled(file: File): BlobId | null {
    const serving = this.#serving.get(file.number);
    if (serving !== undefined) {
      this.#serving.delete(file.number);
      this.#files.close(serving);
    }
    const fetch = this.#fetching.get(file.number);
    if (fetch === undefined) {
      return null;
    }
    this.#drop(file.number);
    this.#wanted.delete(fetch.blob);
    return fetch.blob;
  }

  isServing(file: File): boolean {
    return this.#serving.has(file.number);
  }

  /** Send the home a blob we have. Return false if we don't have it or toxcore refused. */
  serve(home: Friend, blob: BlobId): boolean {
    const size = this.#files.sizeOf(this.path(blob));
    if (size < 0) {
      return false;
    }
    try {
      const file = home.fileSend(BLOB_KIND, BigInt(size), blob, bytesOf(blob));
      this.#serving.set(file.number, this.#files.openRead(this.path(blob)));
      return true;
    } catch (e) {
      if (e instanceof FileSendError) {
        return false;
      }
      throw e;
    }
  }

  /** Send the next chunk of a blob that toxcore asks for. */
  request(file: File, position: number, length: number): void {
    const handle = this.#serving.get(file.number);
    if (handle === undefined) {
      return;
    }
    if (length === 0) {
      this.#serving.delete(file.number);
      this.#files.close(handle);
      return;
    }
    try {
      file.sendChunk(BigInt(position), this.#files.read(handle, position, length));
    } catch (e) {
      // Toxcore will request the chunk again.
      if (!(e instanceof FileSendChunkError)) {
        throw e;
      }
    }
  }

  /** Stop all transfers when the home goes offline. We ask again in the next session. */
  stop(): void {
    for (const number of [...this.#fetching.keys()]) {
      this.#drop(number);
    }
    for (const handle of this.#serving.values()) {
      this.#files.close(handle);
    }
    this.#serving.clear();
    this.#wanted.clear();
  }

  #drop(number: number): void {
    const fetch = this.#fetching.get(number);
    if (fetch !== undefined) {
      this.#fetching.delete(number);
      this.#files.close(fetch.handle);
      this.#files.remove(`${this.path(fetch.blob)}.part`);
    }
  }

  #control(file: File, control: "RESUME" | "CANCEL"): boolean {
    try {
      file.control(control);
      return true;
    } catch (e) {
      if (e instanceof FileControlError) {
        return false;
      }
      throw e;
    }
  }
}
