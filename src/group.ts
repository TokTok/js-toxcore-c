import { equalBytes, toBytes, type Text } from "./bytes.ts";
import type { Connection, UserStatus } from "./events.ts";
import {
  GroupDisconnectError,
  GroupInviteFriendError,
  GroupIsConnectedError,
  GroupKickPeerError,
  GroupLeaveError,
  GroupPeerQueryError,
  GroupSelfNameSetError,
  GroupSelfQueryError,
  GroupSelfStatusSetError,
  GroupSendCustomPacketError,
  GroupSendCustomPrivatePacketError,
  GroupSendMessageError,
  GroupSendPrivateMessageError,
  GroupSetIgnoreError,
  GroupSetPasswordError,
  GroupSetPeerLimitError,
  GroupSetPrivacyStateError,
  GroupSetRoleError,
  GroupSetTopicLockError,
  GroupSetVoiceStateError,
  GroupStateQueryError,
  GroupTopicSetError,
  type ToxError,
} from "./errors.ts";
import type { Friend, MessageType } from "./friend.ts";
import { addon, type ToxHandle } from "./native.ts";

export type GroupPrivacyState = "PUBLIC" | "PRIVATE";

export type GroupTopicLock = "ENABLED" | "DISABLED";

export type GroupVoiceState = "ALL" | "MODERATOR" | "FOUNDER";

export type GroupRole = "FOUNDER" | "MODERATOR" | "USER" | "OBSERVER";

type NotFound = new (code: "GROUP_NOT_FOUND", operation: string) => ToxError;

type PeerNotFound = new (code: "GROUP_NOT_FOUND" | "PEER_NOT_FOUND", operation: string) => ToxError;

/**
 * A group. The handle keeps the chat id, because toxcore gives the number to
 * the next group after we leave. If the number has another chat id now, the
 * handle acts like a group we left: everything throws the `GROUP_NOT_FOUND`
 * error of that function.
 */
export class Group {
  readonly #tox: ToxHandle;
  readonly #chatId: Uint8Array;
  readonly number: number;

  /** @internal Use the methods of `Tox` and the events to get a group. */
  constructor(tox: ToxHandle, number: number, chatId: Uint8Array) {
    this.#tox = tox;
    this.number = number;
    this.#chatId = chatId;
  }

  get chatId(): Uint8Array {
    return this.#chatId.slice();
  }

  /** Whether toxcore still has this group. */
  get exists(): boolean {
    try {
      return equalBytes(addon.tox_group_get_chat_id(this.#tox, this.number), this.#chatId);
    } catch (err) {
      if (err instanceof GroupStateQueryError) {
        return false;
      }
      throw err;
    }
  }

  #check(error: NotFound, operation: string): void {
    if (!this.exists) {
      throw new error("GROUP_NOT_FOUND", operation);
    }
  }

  /** @throws {GroupIsConnectedError} */
  get isConnected(): boolean {
    this.#check(GroupIsConnectedError, "tox_group_is_connected");
    return addon.tox_group_is_connected(this.#tox, this.number);
  }

  /** @throws {GroupDisconnectError} */
  disconnect(): void {
    this.#check(GroupDisconnectError, "tox_group_disconnect");
    addon.tox_group_disconnect(this.#tox, this.number);
  }

  /** @throws {GroupLeaveError} */
  leave(partMessage: Text = ""): void {
    this.#check(GroupLeaveError, "tox_group_leave");
    addon.tox_group_leave(this.#tox, this.number, toBytes(partMessage));
  }

  /** @throws {GroupSelfQueryError} */
  get selfName(): Uint8Array {
    this.#check(GroupSelfQueryError, "tox_group_self_get_name");
    return addon.tox_group_self_get_name(this.#tox, this.number);
  }

  /** @throws {GroupSelfNameSetError} */
  setSelfName(name: Text): void {
    this.#check(GroupSelfNameSetError, "tox_group_self_set_name");
    addon.tox_group_self_set_name(this.#tox, this.number, toBytes(name));
  }

  /** @throws {GroupSelfQueryError} */
  get selfStatus(): UserStatus {
    this.#check(GroupSelfQueryError, "tox_group_self_get_status");
    return addon.tox_group_self_get_status(this.#tox, this.number);
  }

  /** @throws {GroupSelfStatusSetError} */
  setSelfStatus(status: UserStatus): void {
    this.#check(GroupSelfStatusSetError, "tox_group_self_set_status");
    addon.tox_group_self_set_status(this.#tox, this.number, status);
  }

  /** @throws {GroupSelfQueryError} */
  get selfRole(): GroupRole {
    this.#check(GroupSelfQueryError, "tox_group_self_get_role");
    return addon.tox_group_self_get_role(this.#tox, this.number);
  }

  /** @throws {GroupSelfQueryError} */
  get selfPublicKey(): Uint8Array {
    this.#check(GroupSelfQueryError, "tox_group_self_get_public_key");
    return addon.tox_group_self_get_public_key(this.#tox, this.number);
  }

  /** @throws {GroupSelfQueryError} */
  get selfPeer(): GroupPeer {
    this.#check(GroupSelfQueryError, "tox_group_self_get_peer_id");
    const id = addon.tox_group_self_get_peer_id(this.#tox, this.number);
    return new GroupPeer(this.#tox, this, id, this.selfPublicKey);
  }

  /** @throws {GroupStateQueryError} */
  get topic(): Uint8Array {
    this.#check(GroupStateQueryError, "tox_group_get_topic");
    return addon.tox_group_get_topic(this.#tox, this.number);
  }

  /** @throws {GroupTopicSetError} */
  setTopic(topic: Text): void {
    this.#check(GroupTopicSetError, "tox_group_set_topic");
    addon.tox_group_set_topic(this.#tox, this.number, toBytes(topic));
  }

  /** @throws {GroupStateQueryError} */
  get name(): Uint8Array {
    this.#check(GroupStateQueryError, "tox_group_get_name");
    return addon.tox_group_get_name(this.#tox, this.number);
  }

  /** @throws {GroupStateQueryError} */
  get privacyState(): GroupPrivacyState {
    this.#check(GroupStateQueryError, "tox_group_get_privacy_state");
    return addon.tox_group_get_privacy_state(this.#tox, this.number);
  }

  /** @throws {GroupSetPrivacyStateError} */
  setPrivacyState(privacyState: GroupPrivacyState): void {
    this.#check(GroupSetPrivacyStateError, "tox_group_set_privacy_state");
    addon.tox_group_set_privacy_state(this.#tox, this.number, privacyState);
  }

  /** @throws {GroupStateQueryError} */
  get voiceState(): GroupVoiceState {
    this.#check(GroupStateQueryError, "tox_group_get_voice_state");
    return addon.tox_group_get_voice_state(this.#tox, this.number);
  }

  /** @throws {GroupSetVoiceStateError} */
  setVoiceState(voiceState: GroupVoiceState): void {
    this.#check(GroupSetVoiceStateError, "tox_group_set_voice_state");
    addon.tox_group_set_voice_state(this.#tox, this.number, voiceState);
  }

  /** @throws {GroupStateQueryError} */
  get topicLock(): GroupTopicLock {
    this.#check(GroupStateQueryError, "tox_group_get_topic_lock");
    return addon.tox_group_get_topic_lock(this.#tox, this.number);
  }

  /** @throws {GroupSetTopicLockError} */
  setTopicLock(topicLock: GroupTopicLock): void {
    this.#check(GroupSetTopicLockError, "tox_group_set_topic_lock");
    addon.tox_group_set_topic_lock(this.#tox, this.number, topicLock);
  }

  /** @throws {GroupStateQueryError} */
  get peerLimit(): number {
    this.#check(GroupStateQueryError, "tox_group_get_peer_limit");
    return addon.tox_group_get_peer_limit(this.#tox, this.number);
  }

  /** @throws {GroupSetPeerLimitError} */
  setPeerLimit(peerLimit: number): void {
    this.#check(GroupSetPeerLimitError, "tox_group_set_peer_limit");
    addon.tox_group_set_peer_limit(this.#tox, this.number, peerLimit);
  }

  /** @throws {GroupStateQueryError} */
  get password(): Uint8Array {
    this.#check(GroupStateQueryError, "tox_group_get_password");
    return addon.tox_group_get_password(this.#tox, this.number);
  }

  /** @throws {GroupSetPasswordError} */
  setPassword(password: Text): void {
    this.#check(GroupSetPasswordError, "tox_group_set_password");
    addon.tox_group_set_password(this.#tox, this.number, toBytes(password));
  }

  /** @throws {GroupSendMessageError} */
  sendMessage(message: Text, type: MessageType = "NORMAL"): number {
    this.#check(GroupSendMessageError, "tox_group_send_message");
    return addon.tox_group_send_message(this.#tox, this.number, type, toBytes(message));
  }

  /** @throws {GroupSendCustomPacketError} */
  sendCustomPacket(data: Uint8Array, lossless = true): void {
    this.#check(GroupSendCustomPacketError, "tox_group_send_custom_packet");
    addon.tox_group_send_custom_packet(this.#tox, this.number, lossless, data);
  }

  /**
   * Invite a friend of this Tox. A friend of another Tox is `FRIEND_NOT_FOUND`.
   *
   * @throws {GroupInviteFriendError}
   */
  inviteFriend(friend: Friend): void {
    this.#check(GroupInviteFriendError, "tox_group_invite_friend");
    if (!friend.isOf(this.#tox) || !friend.exists) {
      throw new GroupInviteFriendError("FRIEND_NOT_FOUND", "tox_group_invite_friend");
    }
    addon.tox_group_invite_friend(this.#tox, this.number, friend.number);
  }

  /**
   * The peer with this id now.
   *
   * @throws {GroupPeerQueryError}
   */
  peer(id: number): GroupPeer {
    this.#check(GroupPeerQueryError, "tox_group_peer_get_public_key");
    const key = addon.tox_group_peer_get_public_key(this.#tox, this.number, id);
    return new GroupPeer(this.#tox, this, id, key);
  }

  toString(): string {
    return `group ${this.number}`;
  }
}

/**
 * A peer in a group. The handle keeps the public key of the peer. Toxcore
 * reuses peer ids after a peer leaves.
 */
export class GroupPeer {
  readonly #tox: ToxHandle;
  readonly #publicKey: Uint8Array;
  readonly group: Group;
  readonly number: number;

  /** @internal Use the methods of `Group` and the events to get a peer. */
  constructor(tox: ToxHandle, group: Group, number: number, publicKey: Uint8Array) {
    this.#tox = tox;
    this.group = group;
    this.number = number;
    this.#publicKey = publicKey;
  }

  get publicKey(): Uint8Array {
    return this.#publicKey.slice();
  }

  /** Whether the group still has this peer with this id. */
  get exists(): boolean {
    return this.group.exists && this.#hasKey();
  }

  #hasKey(): boolean {
    try {
      return equalBytes(
        addon.tox_group_peer_get_public_key(this.#tox, this.group.number, this.number),
        this.#publicKey
      );
    } catch (err) {
      if (err instanceof GroupPeerQueryError) {
        return false;
      }
      throw err;
    }
  }

  #check(error: PeerNotFound, operation: string): void {
    if (!this.group.exists) {
      throw new error("GROUP_NOT_FOUND", operation);
    }
    if (!this.#hasKey()) {
      throw new error("PEER_NOT_FOUND", operation);
    }
  }

  /** @throws {GroupPeerQueryError} */
  get name(): Uint8Array {
    this.#check(GroupPeerQueryError, "tox_group_peer_get_name");
    return addon.tox_group_peer_get_name(this.#tox, this.group.number, this.number);
  }

  /** @throws {GroupPeerQueryError} */
  get status(): UserStatus {
    this.#check(GroupPeerQueryError, "tox_group_peer_get_status");
    return addon.tox_group_peer_get_status(this.#tox, this.group.number, this.number);
  }

  /** @throws {GroupPeerQueryError} */
  get role(): GroupRole {
    this.#check(GroupPeerQueryError, "tox_group_peer_get_role");
    return addon.tox_group_peer_get_role(this.#tox, this.group.number, this.number);
  }

  /** @throws {GroupPeerQueryError} */
  get connectionStatus(): Connection {
    this.#check(GroupPeerQueryError, "tox_group_peer_get_connection_status");
    return addon.tox_group_peer_get_connection_status(this.#tox, this.group.number, this.number);
  }

  /** @throws {GroupSendPrivateMessageError} */
  sendPrivateMessage(message: Text, type: MessageType = "NORMAL"): number {
    this.#check(GroupSendPrivateMessageError, "tox_group_send_private_message");
    return addon.tox_group_send_private_message(
      this.#tox,
      this.group.number,
      this.number,
      type,
      toBytes(message)
    );
  }

  /** @throws {GroupSendCustomPrivatePacketError} */
  sendCustomPrivatePacket(data: Uint8Array, lossless = true): void {
    this.#check(GroupSendCustomPrivatePacketError, "tox_group_send_custom_private_packet");
    addon.tox_group_send_custom_private_packet(
      this.#tox,
      this.group.number,
      this.number,
      lossless,
      data
    );
  }

  /** @throws {GroupSetIgnoreError} */
  setIgnore(ignore: boolean): void {
    this.#check(GroupSetIgnoreError, "tox_group_set_ignore");
    addon.tox_group_set_ignore(this.#tox, this.group.number, this.number, ignore);
  }

  /** @throws {GroupSetRoleError} */
  setRole(role: GroupRole): void {
    this.#check(GroupSetRoleError, "tox_group_set_role");
    addon.tox_group_set_role(this.#tox, this.group.number, this.number, role);
  }

  /** @throws {GroupKickPeerError} */
  kick(): void {
    this.#check(GroupKickPeerError, "tox_group_kick_peer");
    addon.tox_group_kick_peer(this.#tox, this.group.number, this.number);
  }

  toString(): string {
    return `peer ${this.number} of ${this.group}`;
  }
}
