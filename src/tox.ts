import { toBytes, type Text } from "./bytes.ts";
import { Conference } from "./conference.ts";
import { ConferenceGetIdError, ConferenceJoinError, GroupInviteAcceptError } from "./errors.ts";
import { toxEvent, type ToxEvent, type UserStatus } from "./events.ts";
import { Friend } from "./friend.ts";
import { Group, type GroupPrivacyState } from "./group.ts";
import { addon, type ToxHandle } from "./native.ts";
import { nativeOptions, type ToxOptions } from "./options.ts";
import { sleep } from "./sleep.ts";

/** @internal The handle of a Tox, for the other modules of this package. */
export let handleOf!: (tox: Tox) => ToxHandle;

/** @internal Check whether a Tox is disposed. */
export let isDisposed!: (tox: Tox) => boolean;

/**
 * A Tox instance. `using` disposes of it at the end of the scope, which closes
 * its sockets. Calling `[Symbol.dispose]()` does the same. After that,
 * everything but disposing again throws an error with the code
 * `ERR_USE_AFTER_CLOSE`.
 */
export class Tox implements Disposable {
  readonly #handle: ToxHandle;
  #disposed = false;

  static {
    handleOf = (tox) => tox.#handle;
    isDisposed = (tox) => tox.#disposed;
  }

  /** @throws {NewError} */
  constructor(options: ToxOptions = {}) {
    this.#handle = addon.tox_new(nativeOptions(options));
  }

  /**
   * The Tox address others add us by. It's the public key followed by the
   * nospam and a checksum.
   */
  get address(): Uint8Array {
    return addon.tox_self_get_address(this.#handle);
  }

  get publicKey(): Uint8Array {
    return addon.tox_self_get_public_key(this.#handle);
  }

  /** Everything needed to make this Tox again, through `savedata` in the options. */
  get savedata(): Uint8Array {
    return addon.tox_get_savedata(this.#handle);
  }

  /** @throws {GetPortError} */
  get udpPort(): number {
    return addon.tox_self_get_udp_port(this.#handle);
  }

  /** @throws {GetPortError} */
  get tcpPort(): number {
    return addon.tox_self_get_tcp_port(this.#handle);
  }

  get secretKey(): Uint8Array {
    return addon.tox_self_get_secret_key(this.#handle);
  }

  /** The changeable part of the address. A new one stops old friend requests. */
  get nospam(): number {
    return addon.tox_self_get_nospam(this.#handle);
  }

  setNospam(nospam: number): void {
    addon.tox_self_set_nospam(this.#handle, nospam);
  }

  get name(): Uint8Array {
    return addon.tox_self_get_name(this.#handle);
  }

  /** @throws {SetInfoError} */
  setName(name: Text): void {
    addon.tox_self_set_name(this.#handle, toBytes(name));
  }

  get statusMessage(): Uint8Array {
    return addon.tox_self_get_status_message(this.#handle);
  }

  /** @throws {SetInfoError} */
  setStatusMessage(statusMessage: Text): void {
    addon.tox_self_set_status_message(this.#handle, toBytes(statusMessage));
  }

  get status(): UserStatus {
    return addon.tox_self_get_status(this.#handle);
  }

  setStatus(status: UserStatus): void {
    addon.tox_self_set_status(this.#handle, status);
  }

  /**
   * Send a friend request to a Tox address, with a message.
   *
   * @throws {FriendAddError}
   */
  friendAdd(address: Uint8Array, message: Text): Friend {
    return this.friend(addon.tox_friend_add(this.#handle, address, toBytes(message)));
  }

  /**
   * Add a friend without a request, as when accepting theirs.
   *
   * @throws {FriendAddError}
   */
  friendAddNorequest(publicKey: Uint8Array): Friend {
    return this.friend(addon.tox_friend_add_norequest(this.#handle, publicKey));
  }

  /** @throws {FriendByPublicKeyError} */
  friendByPublicKey(publicKey: Uint8Array): Friend {
    return this.friend(addon.tox_friend_by_public_key(this.#handle, publicKey));
  }

  /**
   * The friend with this number now.
   *
   * @throws {FriendGetPublicKeyError}
   */
  friend(number: number): Friend {
    return new Friend(this.#handle, number, addon.tox_friend_get_public_key(this.#handle, number));
  }

  friends(): Friend[] {
    return addon.tox_self_get_friend_list(this.#handle).map((number) => this.friend(number));
  }

  /** @throws {ConferenceNewError} */
  conferenceNew(): Conference {
    return this.conference(addon.tox_conference_new(this.#handle));
  }

  /**
   * Join the conference of an invite from a friend of this Tox.
   *
   * @throws {ConferenceJoinError}
   */
  conferenceJoin(friend: Friend, cookie: Uint8Array): Conference {
    if (!friend.isOf(this.#handle) || !friend.exists) {
      throw new ConferenceJoinError("FRIEND_NOT_FOUND", "tox_conference_join");
    }
    return this.conference(addon.tox_conference_join(this.#handle, friend.number, cookie));
  }

  /** @throws {ConferenceByIdError} */
  conferenceById(id: Uint8Array): Conference {
    return this.conference(addon.tox_conference_by_id(this.#handle, id));
  }

  /**
   * The conference with this number now.
   *
   * @throws {ConferenceGetIdError}
   */
  conference(number: number): Conference {
    const id = addon.tox_conference_get_id(this.#handle, number);
    if (id === undefined) {
      throw new ConferenceGetIdError("CONFERENCE_NOT_FOUND", "tox_conference_get_id");
    }
    return new Conference(this.#handle, number, id);
  }

  conferences(): Conference[] {
    return addon.tox_conference_get_chatlist(this.#handle).map((number) => this.conference(number));
  }

  /** @throws {GroupNewError} */
  groupNew(privacyState: GroupPrivacyState, groupName: Text, name: Text): Group {
    return this.group(
      addon.tox_group_new(this.#handle, privacyState, toBytes(groupName), toBytes(name))
    );
  }

  /**
   * Join a public group by its chat id.
   *
   * @throws {GroupJoinError}
   */
  groupJoin(chatId: Uint8Array, name: Text, password: Text = ""): Group {
    return this.group(addon.tox_group_join(this.#handle, chatId, toBytes(name), toBytes(password)));
  }

  /**
   * Join the group of an invite from a friend of this Tox.
   *
   * @throws {GroupInviteAcceptError}
   */
  groupInviteAccept(
    friend: Friend,
    inviteData: Uint8Array,
    name: Text,
    password: Text = ""
  ): Group {
    if (!friend.isOf(this.#handle) || !friend.exists) {
      throw new GroupInviteAcceptError("FRIEND_NOT_FOUND", "tox_group_invite_accept");
    }
    return this.group(
      addon.tox_group_invite_accept(
        this.#handle,
        friend.number,
        inviteData,
        toBytes(name),
        toBytes(password)
      )
    );
  }

  /** @throws {GroupByIdError} */
  groupById(chatId: Uint8Array): Group {
    return this.group(addon.tox_group_by_id(this.#handle, chatId));
  }

  /**
   * The group with this number now.
   *
   * @throws {GroupStateQueryError}
   */
  group(number: number): Group {
    return new Group(this.#handle, number, addon.tox_group_get_chat_id(this.#handle, number));
  }

  groups(): Group[] {
    return addon.tox_group_get_group_list(this.#handle).map((number) => this.group(number));
  }

  /**
   * Add a DHT node to connect through. Its DHT id is the `dhtId` of its Tox.
   *
   * @throws {BootstrapError}
   */
  bootstrap(host: string, port: number, dhtId: Uint8Array): void {
    addon.tox_bootstrap(this.#handle, host, port, dhtId);
  }

  /** @throws {BootstrapError} */
  addTcpRelay(host: string, port: number, dhtId: Uint8Array): void {
    addon.tox_add_tcp_relay(this.#handle, host, port, dhtId);
  }

  get dhtId(): Uint8Array {
    return addon.tox_self_get_dht_id(this.#handle);
  }

  /** The time to wait before the next `iterate()`, in milliseconds. */
  get iterationInterval(): number {
    return addon.tox_iteration_interval(this.#handle);
  }

  /**
   * Do the network work that's due and return what happened since the last
   * time.
   *
   * @throws {EventsIterateError}
   */
  iterate(): ToxEvent[] {
    return addon
      .tox_events_iterate(this.#handle)
      .map((e) => toxEvent(this.#handle, e))
      .filter((e) => e !== undefined);
  }

  /**
   * Iterate forever, `iterationInterval` apart, and yield the events. It
   * ends when this Tox is disposed.
   */
  async *events(): AsyncGenerator<ToxEvent, void, undefined> {
    while (!this.#disposed) {
      for (const event of this.iterate()) {
        yield event;
        if (this.#disposed) {
          return;
        }
      }
      await sleep(this.iterationInterval);
    }
  }

  [Symbol.dispose](): void {
    this.#disposed = true;
    addon.tox_kill(this.#handle);
  }
}
