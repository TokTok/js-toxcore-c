import { equalBytes, toBytes, type Text } from "./bytes.ts";
import {
  FileByIdError,
  FileGetError,
  FileSendError,
  FriendCustomPacketError,
  FriendDeleteError,
  FriendGetLastOnlineError,
  FriendQueryError,
  FriendSendMessageError,
  SetTypingError,
  type ToxError,
} from "./errors.ts";
import { File } from "./file.ts";
import { addon, type ToxHandle } from "./native.ts";

export type MessageType = "NORMAL" | "ACTION";

/**
 * A friend. The handle keeps the public key of the friend, because toxcore can
 * give the number to someone else after a delete. If the number has another
 * key now, the handle acts like a deleted friend: everything throws the
 * `FRIEND_NOT_FOUND` error of that function.
 */
export class Friend {
  readonly #tox: ToxHandle;
  readonly #publicKey: Uint8Array;
  readonly number: number;

  /** @internal Use the methods of `Tox` to get a friend. */
  constructor(tox: ToxHandle, number: number, publicKey: Uint8Array) {
    this.#tox = tox;
    this.number = number;
    this.#publicKey = publicKey;
  }

  get publicKey(): Uint8Array {
    return this.#publicKey.slice();
  }

  /** @internal Whether this is a friend of that Tox. */
  isOf(tox: ToxHandle): boolean {
    return this.#tox === tox;
  }

  /** Whether toxcore still has this friend. */
  get exists(): boolean {
    return (
      addon.tox_friend_exists(this.#tox, this.number) &&
      equalBytes(addon.tox_friend_get_public_key(this.#tox, this.number), this.#publicKey)
    );
  }

  #check(error: new (code: "FRIEND_NOT_FOUND", operation: string) => ToxError, operation: string) {
    if (!this.exists) {
      throw new error("FRIEND_NOT_FOUND", operation);
    }
  }

  /** @throws {FriendDeleteError} */
  delete(): void {
    this.#check(FriendDeleteError, "tox_friend_delete");
    addon.tox_friend_delete(this.#tox, this.number);
  }

  /** @throws {FriendQueryError} */
  get name(): Uint8Array {
    this.#check(FriendQueryError, "tox_friend_get_name");
    return addon.tox_friend_get_name(this.#tox, this.number);
  }

  /** @throws {FriendQueryError} */
  get statusMessage(): Uint8Array {
    this.#check(FriendQueryError, "tox_friend_get_status_message");
    return addon.tox_friend_get_status_message(this.#tox, this.number);
  }

  /**
   * Send a message. The read receipt event has the returned id.
   *
   * @throws {FriendSendMessageError}
   */
  sendMessage(message: Text, type: MessageType = "NORMAL"): number {
    this.#check(FriendSendMessageError, "tox_friend_send_message");
    return addon.tox_friend_send_message(this.#tox, this.number, type, toBytes(message));
  }

  /**
   * The last time the friend was online.
   *
   * @throws {FriendGetLastOnlineError}
   */
  get lastOnline(): Date {
    this.#check(FriendGetLastOnlineError, "tox_friend_get_last_online");
    return new Date(Number(addon.tox_friend_get_last_online(this.#tox, this.number)) * 1000);
  }

  /** @throws {SetTypingError} */
  setTyping(typing: boolean): void {
    this.#check(SetTypingError, "tox_self_set_typing");
    addon.tox_self_set_typing(this.#tox, this.number, typing);
  }

  /**
   * Send a packet that may get lost. Its first byte is from 192 to 254.
   *
   * @throws {FriendCustomPacketError}
   */
  sendLossyPacket(data: Uint8Array): void {
    this.#check(FriendCustomPacketError, "tox_friend_send_lossy_packet");
    addon.tox_friend_send_lossy_packet(this.#tox, this.number, data);
  }

  /**
   * Send a packet that arrives, in order. Its first byte is 69 or from 160 to
   * 191.
   *
   * @throws {FriendCustomPacketError}
   */
  sendLosslessPacket(data: Uint8Array): void {
    this.#check(FriendCustomPacketError, "tox_friend_send_lossless_packet");
    addon.tox_friend_send_lossless_packet(this.#tox, this.number, data);
  }

  /**
   * Offer a file. Without an `id`, toxcore makes a random one. The file's
   * `FILE_CHUNK_REQUEST` events ask for the data.
   *
   * @throws {FileSendError}
   */
  fileSend(kind: number, size: bigint, filename: Text, id?: Uint8Array): File {
    this.#check(FileSendError, "tox_file_send");
    return this.file(
      addon.tox_file_send(this.#tox, this.number, kind, size, id, toBytes(filename))
    );
  }

  /**
   * The transfer with this number now.
   *
   * @throws {FileGetError}
   */
  file(number: number): File {
    this.#check(FileGetError, "tox_file_get_file_id");
    return new File(
      this.#tox,
      this,
      number,
      addon.tox_file_get_file_id(this.#tox, this.number, number)
    );
  }

  /** @throws {FileByIdError} */
  fileById(id: Uint8Array): File {
    this.#check(FileByIdError, "tox_file_by_id");
    return this.file(addon.tox_file_by_id(this.#tox, this.number, id));
  }

  toString(): string {
    return `friend ${this.number}`;
  }
}
