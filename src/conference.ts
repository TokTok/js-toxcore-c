import { equalBytes, toBytes, type Text } from "./bytes.ts";
import {
  ConferenceDeleteError,
  ConferenceGetTypeError,
  ConferenceInviteError,
  ConferencePeerQueryError,
  ConferenceSendMessageError,
  ConferenceSetMaxOfflineError,
  ConferenceTitleError,
  type ToxError,
} from "./errors.ts";
import type { Friend, MessageType } from "./friend.ts";
import { addon, type ToxHandle } from "./native.ts";

export type ConferenceType = "TEXT" | "AV";

type NotFound = new (code: "CONFERENCE_NOT_FOUND", operation: string) => ToxError;

/**
 * A conference. The handle keeps the conference id, because toxcore gives the
 * number to the next conference after a delete. If the number has another id
 * now, the handle acts like a deleted conference: everything throws the
 * `CONFERENCE_NOT_FOUND` error of that function.
 */
export class Conference {
  readonly #tox: ToxHandle;
  readonly #id: Uint8Array;
  readonly number: number;

  /** @internal Use the methods of `Tox` and the events to get a conference. */
  constructor(tox: ToxHandle, number: number, id: Uint8Array) {
    this.#tox = tox;
    this.number = number;
    this.#id = id;
  }

  get id(): Uint8Array {
    return this.#id.slice();
  }

  /** Whether toxcore still has this conference. */
  get exists(): boolean {
    const id = addon.tox_conference_get_id(this.#tox, this.number);
    return id !== undefined && equalBytes(id, this.#id);
  }

  #check(error: NotFound, operation: string): void {
    if (!this.exists) {
      throw new error("CONFERENCE_NOT_FOUND", operation);
    }
  }

  /** @throws {ConferenceDeleteError} */
  delete(): void {
    this.#check(ConferenceDeleteError, "tox_conference_delete");
    addon.tox_conference_delete(this.#tox, this.number);
  }

  /** @throws {ConferencePeerQueryError} */
  get peerCount(): number {
    this.#check(ConferencePeerQueryError, "tox_conference_peer_count");
    return addon.tox_conference_peer_count(this.#tox, this.number);
  }

  /** @throws {ConferencePeerQueryError} */
  get offlinePeerCount(): number {
    this.#check(ConferencePeerQueryError, "tox_conference_offline_peer_count");
    return addon.tox_conference_offline_peer_count(this.#tox, this.number);
  }

  /** @throws {ConferenceSetMaxOfflineError} */
  setMaxOffline(maxOffline: number): void {
    this.#check(ConferenceSetMaxOfflineError, "tox_conference_set_max_offline");
    addon.tox_conference_set_max_offline(this.#tox, this.number, maxOffline);
  }

  /**
   * Invite a friend of this Tox. A friend of another Tox is `FRIEND_NOT_FOUND`.
   *
   * @throws {ConferenceInviteError}
   */
  invite(friend: Friend): void {
    this.#check(ConferenceInviteError, "tox_conference_invite");
    if (!friend.isOf(this.#tox) || !friend.exists) {
      throw new ConferenceInviteError("FRIEND_NOT_FOUND", "tox_conference_invite");
    }
    addon.tox_conference_invite(this.#tox, friend.number, this.number);
  }

  /** @throws {ConferenceSendMessageError} */
  sendMessage(message: Text, type: MessageType = "NORMAL"): void {
    this.#check(ConferenceSendMessageError, "tox_conference_send_message");
    addon.tox_conference_send_message(this.#tox, this.number, type, toBytes(message));
  }

  /** @throws {ConferenceTitleError} */
  get title(): Uint8Array {
    this.#check(ConferenceTitleError, "tox_conference_get_title");
    return addon.tox_conference_get_title(this.#tox, this.number);
  }

  /** @throws {ConferenceTitleError} */
  setTitle(title: Text): void {
    this.#check(ConferenceTitleError, "tox_conference_set_title");
    addon.tox_conference_set_title(this.#tox, this.number, toBytes(title));
  }

  /** @throws {ConferenceGetTypeError} */
  get type(): ConferenceType {
    this.#check(ConferenceGetTypeError, "tox_conference_get_type");
    return addon.tox_conference_get_type(this.#tox, this.number);
  }

  /**
   * The peer with this number now. Numbers change when peers leave.
   *
   * @throws {ConferencePeerQueryError}
   */
  peer(number: number): ConferencePeer {
    this.#check(ConferencePeerQueryError, "tox_conference_peer_get_public_key");
    const key = addon.tox_conference_peer_get_public_key(this.#tox, this.number, number);
    return new ConferencePeer(this.#tox, this, number, key);
  }

  /** @throws {ConferencePeerQueryError} */
  peers(): ConferencePeer[] {
    return Array.from({ length: this.peerCount }, (_, number) => this.peer(number));
  }

  /** @throws {ConferencePeerQueryError} */
  offlinePeer(number: number): ConferenceOfflinePeer {
    this.#check(ConferencePeerQueryError, "tox_conference_offline_peer_get_public_key");
    const key = addon.tox_conference_offline_peer_get_public_key(this.#tox, this.number, number);
    return new ConferenceOfflinePeer(this.#tox, this, number, key);
  }

  /** @throws {ConferencePeerQueryError} */
  offlinePeers(): ConferenceOfflinePeer[] {
    return Array.from({ length: this.offlinePeerCount }, (_, number) => this.offlinePeer(number));
  }

  toString(): string {
    return `conference ${this.number}`;
  }
}

/**
 * A peer in a conference. The handle keeps the public key of the peer, because
 * the numbers of the other peers change when one leaves.
 */
export class ConferencePeer {
  readonly #tox: ToxHandle;
  readonly #publicKey: Uint8Array;
  readonly conference: Conference;
  readonly number: number;

  /** @internal Use the methods of `Conference` and the events to get a peer. */
  constructor(tox: ToxHandle, conference: Conference, number: number, publicKey: Uint8Array) {
    this.#tox = tox;
    this.conference = conference;
    this.number = number;
    this.#publicKey = publicKey;
  }

  get publicKey(): Uint8Array {
    return this.#publicKey.slice();
  }

  /** Whether the conference still has this peer with this number. */
  get exists(): boolean {
    if (!this.conference.exists) {
      return false;
    }
    try {
      return equalBytes(
        addon.tox_conference_peer_get_public_key(this.#tox, this.conference.number, this.number),
        this.#publicKey
      );
    } catch (err) {
      if (err instanceof ConferencePeerQueryError) {
        return false;
      }
      throw err;
    }
  }

  #check(operation: string): void {
    if (!this.conference.exists) {
      throw new ConferencePeerQueryError("CONFERENCE_NOT_FOUND", operation);
    }
    if (!this.exists) {
      throw new ConferencePeerQueryError("PEER_NOT_FOUND", operation);
    }
  }

  /** @throws {ConferencePeerQueryError} */
  get name(): Uint8Array {
    this.#check("tox_conference_peer_get_name");
    return addon.tox_conference_peer_get_name(this.#tox, this.conference.number, this.number);
  }

  /**
   * Whether this peer is us.
   *
   * @throws {ConferencePeerQueryError}
   */
  get isOurs(): boolean {
    this.#check("tox_conference_peer_number_is_ours");
    return addon.tox_conference_peer_number_is_ours(this.#tox, this.conference.number, this.number);
  }

  toString(): string {
    return `peer ${this.number} of ${this.conference}`;
  }
}

/** A peer that was in a conference and went offline. */
export class ConferenceOfflinePeer {
  readonly #tox: ToxHandle;
  readonly #publicKey: Uint8Array;
  readonly conference: Conference;
  readonly number: number;

  /** @internal Use the methods of `Conference` to get an offline peer. */
  constructor(tox: ToxHandle, conference: Conference, number: number, publicKey: Uint8Array) {
    this.#tox = tox;
    this.conference = conference;
    this.number = number;
    this.#publicKey = publicKey;
  }

  get publicKey(): Uint8Array {
    return this.#publicKey.slice();
  }

  /** Whether the conference still has this offline peer with this number. */
  get exists(): boolean {
    if (!this.conference.exists) {
      return false;
    }
    try {
      return equalBytes(
        addon.tox_conference_offline_peer_get_public_key(
          this.#tox,
          this.conference.number,
          this.number
        ),
        this.#publicKey
      );
    } catch (err) {
      if (err instanceof ConferencePeerQueryError) {
        return false;
      }
      throw err;
    }
  }

  #check(operation: string): void {
    if (!this.conference.exists) {
      throw new ConferencePeerQueryError("CONFERENCE_NOT_FOUND", operation);
    }
    if (!this.exists) {
      throw new ConferencePeerQueryError("PEER_NOT_FOUND", operation);
    }
  }

  /** @throws {ConferencePeerQueryError} */
  get name(): Uint8Array {
    this.#check("tox_conference_offline_peer_get_name");
    return addon.tox_conference_offline_peer_get_name(
      this.#tox,
      this.conference.number,
      this.number
    );
  }

  /** @throws {ConferencePeerQueryError} */
  get lastActive(): Date {
    this.#check("tox_conference_offline_peer_get_last_active");
    const seconds = addon.tox_conference_offline_peer_get_last_active(
      this.#tox,
      this.conference.number,
      this.number
    );
    return new Date(Number(seconds) * 1000);
  }

  toString(): string {
    return `offline peer ${this.number} of ${this.conference}`;
  }
}
