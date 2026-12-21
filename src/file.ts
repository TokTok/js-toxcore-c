import {
  FileControlError,
  FileGetError,
  FileSeekError,
  FileSendChunkError,
  type ToxError,
} from "./errors.ts";
import { equalBytes } from "./bytes.ts";
import type { Friend } from "./friend.ts";
import { addon, type ToxHandle } from "./native.ts";

export type FileControl = "RESUME" | "PAUSE" | "CANCEL";

/** The file kinds toxcore knows. Others are numbers too, and mean what the
 * clients agree on. */
export const FileKind = addon.file_kinds;

// TODO(iphydf): Keep the serial of the transfer instead, once toxcore has file
// serials. Then a file sent again is another file.
/**
 * A file transfer with a friend. The handle keeps the id of the file, because
 * toxcore gives the number to the next file once this one ends. After that,
 * the handle acts like an ended transfer: everything throws the `NOT_FOUND`
 * error of that function. A file that the friend sends again with the same id
 * and gets the same number is the same file to the handle.
 */
export class File {
  readonly #tox: ToxHandle;
  readonly friend: Friend;
  readonly number: number;
  /** The id the sender gave the file. An avatar's is its hash. */
  readonly id: Uint8Array;

  /** @internal Use the methods of `Friend` and the events to get a file. */
  constructor(tox: ToxHandle, friend: Friend, number: number, id: Uint8Array) {
    this.#tox = tox;
    this.friend = friend;
    this.number = number;
    this.id = id;
  }

  /** Whether toxcore still has this transfer. */
  get exists(): boolean {
    return this.friend.exists && this.#hasId();
  }

  #hasId(): boolean {
    try {
      return equalBytes(
        addon.tox_file_get_file_id(this.#tox, this.friend.number, this.number),
        this.id
      );
    } catch (err) {
      if (err instanceof FileGetError) {
        return false;
      }
      throw err;
    }
  }

  #check(
    error: new (code: "FRIEND_NOT_FOUND" | "NOT_FOUND", operation: string) => ToxError,
    operation: string
  ): void {
    if (!this.friend.exists) {
      throw new error("FRIEND_NOT_FOUND", operation);
    }
    if (!this.#hasId()) {
      throw new error("NOT_FOUND", operation);
    }
  }

  /** @throws {FileControlError} */
  control(control: FileControl): void {
    this.#check(FileControlError, "tox_file_control");
    addon.tox_file_control(this.#tox, this.friend.number, this.number, control);
  }

  /**
   * Ask for the rest of an incoming file from a position on. Only before it's
   * resumed.
   *
   * @throws {FileSeekError}
   */
  seek(position: bigint): void {
    this.#check(FileSeekError, "tox_file_seek");
    addon.tox_file_seek(this.#tox, this.friend.number, this.number, position);
  }

  /**
   * Send the chunk a `FILE_CHUNK_REQUEST` event asked for.
   *
   * @throws {FileSendChunkError}
   */
  sendChunk(position: bigint, data: Uint8Array): void {
    this.#check(FileSendChunkError, "tox_file_send_chunk");
    addon.tox_file_send_chunk(this.#tox, this.friend.number, this.number, position, data);
  }

  toString(): string {
    return `file ${this.number} of ${this.friend}`;
  }
}
