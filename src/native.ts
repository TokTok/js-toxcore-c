import { addon as nativeAddon } from "#addon";


import * as errors from "./errors.ts";
import * as toxavErrors from "./toxav-errors.ts";
import type { ConferenceType } from "./conference.ts";
import type { Connection, NativeEvent, UserStatus } from "./events.ts";
import type { FileControl } from "./file.ts";
import type { MessageType } from "./friend.ts";
import type { GroupPrivacyState, GroupRole, GroupTopicLock, GroupVoiceState } from "./group.ts";
import type { NativeOptions } from "./options.ts";
import type { CallControl, NativeAVEvent } from "./toxav.ts";

declare const toxHandle: unique symbol;

/** A Tox instance in C memory. Only the addon can make or read one. */
export type ToxHandle = { readonly [toxHandle]: true };

declare const passKeyHandle: unique symbol;

/** A pass key in C memory. Only the addon can make or read one. */
export type PassKeyHandle = { readonly [passKeyHandle]: true };

declare const avHandle: unique symbol;

/** A ToxAV instance in C memory. Only the addon can make or read one. */
export type AVHandle = { readonly [avHandle]: true };

type ErrorClass = new (code: never, operation: string) => Error;

/** The functions of the C addon. They keep the C names. */
interface Addon {
  set_errors(errors: Record<string, ErrorClass>): void;
  tox_new(options: NativeOptions): ToxHandle;
  tox_kill(tox: ToxHandle): void;
  tox_self_get_address(tox: ToxHandle): Uint8Array;
  tox_self_get_public_key(tox: ToxHandle): Uint8Array;
  tox_get_savedata(tox: ToxHandle): Uint8Array;
  tox_self_get_udp_port(tox: ToxHandle): number;
  tox_friend_add(tox: ToxHandle, address: Uint8Array, message: Uint8Array): number;
  tox_friend_add_norequest(tox: ToxHandle, publicKey: Uint8Array): number;
  tox_friend_by_public_key(tox: ToxHandle, publicKey: Uint8Array): number;
  tox_friend_delete(tox: ToxHandle, friendNumber: number): void;
  tox_friend_exists(tox: ToxHandle, friendNumber: number): boolean;
  tox_friend_get_public_key(tox: ToxHandle, friendNumber: number): Uint8Array;
  tox_self_get_friend_list(tox: ToxHandle): number[];
  tox_friend_get_name(tox: ToxHandle, friendNumber: number): Uint8Array;
  tox_friend_get_status_message(tox: ToxHandle, friendNumber: number): Uint8Array;
  tox_friend_send_message(
    tox: ToxHandle,
    friendNumber: number,
    type: MessageType,
    message: Uint8Array
  ): number;
  tox_bootstrap(tox: ToxHandle, host: string, port: number, dhtId: Uint8Array): void;
  tox_add_tcp_relay(tox: ToxHandle, host: string, port: number, dhtId: Uint8Array): void;
  tox_self_get_dht_id(tox: ToxHandle): Uint8Array;
  tox_iteration_interval(tox: ToxHandle): number;
  tox_events_iterate(tox: ToxHandle): NativeEvent[];
  tox_self_get_secret_key(tox: ToxHandle): Uint8Array;
  tox_self_get_nospam(tox: ToxHandle): number;
  tox_self_set_nospam(tox: ToxHandle, nospam: number): void;
  tox_self_set_name(tox: ToxHandle, name: Uint8Array): void;
  tox_self_get_name(tox: ToxHandle): Uint8Array;
  tox_self_set_status_message(tox: ToxHandle, statusMessage: Uint8Array): void;
  tox_self_get_status_message(tox: ToxHandle): Uint8Array;
  tox_self_set_status(tox: ToxHandle, status: UserStatus): void;
  tox_self_get_status(tox: ToxHandle): UserStatus;
  tox_self_get_tcp_port(tox: ToxHandle): number;
  tox_self_set_typing(tox: ToxHandle, friendNumber: number, typing: boolean): void;
  tox_friend_get_last_online(tox: ToxHandle, friendNumber: number): bigint;
  tox_friend_send_lossy_packet(tox: ToxHandle, friendNumber: number, data: Uint8Array): void;
  tox_friend_send_lossless_packet(tox: ToxHandle, friendNumber: number, data: Uint8Array): void;
  tox_file_send(
    tox: ToxHandle,
    friendNumber: number,
    kind: number,
    fileSize: bigint,
    fileId: Uint8Array | undefined,
    filename: Uint8Array
  ): number;
  tox_file_control(
    tox: ToxHandle,
    friendNumber: number,
    fileNumber: number,
    control: FileControl
  ): void;
  tox_file_seek(tox: ToxHandle, friendNumber: number, fileNumber: number, position: bigint): void;
  tox_file_get_file_id(tox: ToxHandle, friendNumber: number, fileNumber: number): Uint8Array;
  tox_file_get_serial(tox: ToxHandle, friendNumber: number, fileNumber: number): bigint;
  tox_file_by_id(tox: ToxHandle, friendNumber: number, fileId: Uint8Array): number;
  tox_file_send_chunk(
    tox: ToxHandle,
    friendNumber: number,
    fileNumber: number,
    position: bigint,
    data: Uint8Array
  ): void;
  tox_conference_new(tox: ToxHandle): number;
  tox_conference_delete(tox: ToxHandle, conferenceNumber: number): void;
  tox_conference_peer_count(tox: ToxHandle, conferenceNumber: number): number;
  tox_conference_peer_get_name(tox: ToxHandle, conferenceNumber: number, peer: number): Uint8Array;
  tox_conference_peer_get_public_key(
    tox: ToxHandle,
    conferenceNumber: number,
    peer: number
  ): Uint8Array;
  tox_conference_peer_number_is_ours(
    tox: ToxHandle,
    conferenceNumber: number,
    peer: number
  ): boolean;
  tox_conference_offline_peer_count(tox: ToxHandle, conferenceNumber: number): number;
  tox_conference_offline_peer_get_name(
    tox: ToxHandle,
    conferenceNumber: number,
    peer: number
  ): Uint8Array;
  tox_conference_offline_peer_get_public_key(
    tox: ToxHandle,
    conferenceNumber: number,
    peer: number
  ): Uint8Array;
  tox_conference_offline_peer_get_last_active(
    tox: ToxHandle,
    conferenceNumber: number,
    peer: number
  ): bigint;
  tox_conference_set_max_offline(tox: ToxHandle, conferenceNumber: number, max: number): void;
  tox_conference_invite(tox: ToxHandle, friendNumber: number, conferenceNumber: number): void;
  tox_conference_join(tox: ToxHandle, friendNumber: number, cookie: Uint8Array): number;
  tox_conference_send_message(
    tox: ToxHandle,
    conferenceNumber: number,
    type: MessageType,
    message: Uint8Array
  ): void;
  tox_conference_get_title(tox: ToxHandle, conferenceNumber: number): Uint8Array;
  tox_conference_set_title(tox: ToxHandle, conferenceNumber: number, title: Uint8Array): void;
  tox_conference_get_chatlist(tox: ToxHandle): number[];
  tox_conference_get_type(tox: ToxHandle, conferenceNumber: number): ConferenceType;
  /** The id, or `undefined` if there's no such conference. */
  tox_conference_get_id(tox: ToxHandle, conferenceNumber: number): Uint8Array | undefined;
  tox_conference_by_id(tox: ToxHandle, id: Uint8Array): number;
  tox_group_new(
    tox: ToxHandle,
    privacyState: GroupPrivacyState,
    groupName: Uint8Array,
    name: Uint8Array
  ): number;
  tox_group_join(
    tox: ToxHandle,
    chatId: Uint8Array,
    name: Uint8Array,
    password: Uint8Array
  ): number;
  tox_group_is_connected(tox: ToxHandle, groupNumber: number): boolean;
  tox_group_disconnect(tox: ToxHandle, groupNumber: number): void;
  tox_group_leave(tox: ToxHandle, groupNumber: number, partMessage: Uint8Array): void;
  tox_group_self_set_name(tox: ToxHandle, groupNumber: number, name: Uint8Array): void;
  tox_group_self_get_name(tox: ToxHandle, groupNumber: number): Uint8Array;
  tox_group_self_set_status(tox: ToxHandle, groupNumber: number, status: UserStatus): void;
  tox_group_self_get_status(tox: ToxHandle, groupNumber: number): UserStatus;
  tox_group_self_get_role(tox: ToxHandle, groupNumber: number): GroupRole;
  tox_group_self_get_peer_id(tox: ToxHandle, groupNumber: number): number;
  tox_group_self_get_public_key(tox: ToxHandle, groupNumber: number): Uint8Array;
  tox_group_peer_get_name(tox: ToxHandle, groupNumber: number, peer: number): Uint8Array;
  tox_group_peer_get_status(tox: ToxHandle, groupNumber: number, peer: number): UserStatus;
  tox_group_peer_get_role(tox: ToxHandle, groupNumber: number, peer: number): GroupRole;
  tox_group_peer_get_connection_status(
    tox: ToxHandle,
    groupNumber: number,
    peer: number
  ): Connection;
  tox_group_peer_get_public_key(tox: ToxHandle, groupNumber: number, peer: number): Uint8Array;
  tox_group_set_topic(tox: ToxHandle, groupNumber: number, topic: Uint8Array): void;
  tox_group_get_topic(tox: ToxHandle, groupNumber: number): Uint8Array;
  tox_group_get_name(tox: ToxHandle, groupNumber: number): Uint8Array;
  tox_group_get_password(tox: ToxHandle, groupNumber: number): Uint8Array;
  tox_group_get_chat_id(tox: ToxHandle, groupNumber: number): Uint8Array;
  tox_group_by_id(tox: ToxHandle, chatId: Uint8Array): number;
  tox_group_get_group_list(tox: ToxHandle): number[];
  tox_group_get_privacy_state(tox: ToxHandle, groupNumber: number): GroupPrivacyState;
  tox_group_get_voice_state(tox: ToxHandle, groupNumber: number): GroupVoiceState;
  tox_group_get_topic_lock(tox: ToxHandle, groupNumber: number): GroupTopicLock;
  tox_group_get_peer_limit(tox: ToxHandle, groupNumber: number): number;
  tox_group_send_message(
    tox: ToxHandle,
    groupNumber: number,
    type: MessageType,
    message: Uint8Array
  ): number;
  tox_group_send_private_message(
    tox: ToxHandle,
    groupNumber: number,
    peer: number,
    type: MessageType,
    message: Uint8Array
  ): number;
  tox_group_send_custom_packet(
    tox: ToxHandle,
    groupNumber: number,
    lossless: boolean,
    data: Uint8Array
  ): void;
  tox_group_send_custom_private_packet(
    tox: ToxHandle,
    groupNumber: number,
    peer: number,
    lossless: boolean,
    data: Uint8Array
  ): void;
  tox_group_invite_friend(tox: ToxHandle, groupNumber: number, friendNumber: number): void;
  tox_group_invite_accept(
    tox: ToxHandle,
    friendNumber: number,
    inviteData: Uint8Array,
    name: Uint8Array,
    password: Uint8Array
  ): number;
  tox_group_set_password(tox: ToxHandle, groupNumber: number, password: Uint8Array): void;
  tox_group_set_topic_lock(tox: ToxHandle, groupNumber: number, topicLock: GroupTopicLock): void;
  tox_group_set_voice_state(tox: ToxHandle, groupNumber: number, voiceState: GroupVoiceState): void;
  tox_group_set_privacy_state(
    tox: ToxHandle,
    groupNumber: number,
    privacyState: GroupPrivacyState
  ): void;
  tox_group_set_peer_limit(tox: ToxHandle, groupNumber: number, peerLimit: number): void;
  tox_group_set_ignore(tox: ToxHandle, groupNumber: number, peer: number, ignore: boolean): void;
  tox_group_set_role(tox: ToxHandle, groupNumber: number, peer: number, role: GroupRole): void;
  tox_group_kick_peer(tox: ToxHandle, groupNumber: number, peer: number): void;
  tox_pass_encrypt(plaintext: Uint8Array, passphrase: Uint8Array): Uint8Array;
  tox_pass_decrypt(ciphertext: Uint8Array, passphrase: Uint8Array): Uint8Array;
  tox_pass_key_derive(passphrase: Uint8Array): PassKeyHandle;
  tox_pass_key_derive_with_salt(passphrase: Uint8Array, salt: Uint8Array): PassKeyHandle;
  tox_pass_key_free(key: PassKeyHandle): void;
  tox_pass_key_encrypt(key: PassKeyHandle, plaintext: Uint8Array): Uint8Array;
  tox_pass_key_decrypt(key: PassKeyHandle, ciphertext: Uint8Array): Uint8Array;
  tox_get_salt(ciphertext: Uint8Array): Uint8Array;
  tox_is_data_encrypted(data: Uint8Array): boolean;
  toxav_new(tox: ToxHandle): AVHandle;
  toxav_kill(av: AVHandle): void;
  toxav_iteration_interval(av: AVHandle): number;
  toxav_iterate(av: AVHandle): NativeAVEvent[];
  toxav_call(av: AVHandle, friendNumber: number, audioBitRate: number, videoBitRate: number): void;
  toxav_answer(
    av: AVHandle,
    friendNumber: number,
    audioBitRate: number,
    videoBitRate: number
  ): void;
  toxav_call_control(av: AVHandle, friendNumber: number, control: CallControl): void;
  toxav_audio_set_bit_rate(av: AVHandle, friendNumber: number, bitRate: number): void;
  toxav_video_set_bit_rate(av: AVHandle, friendNumber: number, bitRate: number): void;
  toxav_audio_send_frame(
    av: AVHandle,
    friendNumber: number,
    pcm: Int16Array,
    channels: number,
    samplingRate: number
  ): void;
  toxav_video_send_frame(
    av: AVHandle,
    friendNumber: number,
    width: number,
    height: number,
    y: Uint8Array,
    u: Uint8Array,
    v: Uint8Array
  ): void;
  readonly file_kinds: {
    readonly DATA: number;
    readonly AVATAR: number;
    readonly STICKER: number;
    readonly SHA1: number;
  };
  readonly constants: {
    readonly PUBLIC_KEY_SIZE: number;
    readonly SECRET_KEY_SIZE: number;
    readonly DHT_ID_SIZE: number;
    readonly CONFERENCE_ID_SIZE: number;
    readonly NOSPAM_SIZE: number;
    readonly ADDRESS_SIZE: number;
    readonly HASH_SIZE: number;
    readonly FILE_ID_SIZE: number;
    readonly GROUP_CHAT_ID_SIZE: number;
    readonly GROUP_PEER_PUBLIC_KEY_SIZE: number;
    readonly MAX_NAME_LENGTH: number;
    readonly MAX_STATUS_MESSAGE_LENGTH: number;
    readonly MAX_FRIEND_REQUEST_LENGTH: number;
    readonly MAX_MESSAGE_LENGTH: number;
    readonly MAX_CUSTOM_PACKET_LENGTH: number;
    readonly MAX_FILENAME_LENGTH: number;
    readonly MAX_HOSTNAME_LENGTH: number;
    readonly GROUP_MAX_TOPIC_LENGTH: number;
    readonly GROUP_MAX_PART_LENGTH: number;
    readonly GROUP_MAX_MESSAGE_LENGTH: number;
    readonly GROUP_MAX_CUSTOM_LOSSY_PACKET_LENGTH: number;
    readonly GROUP_MAX_CUSTOM_LOSSLESS_PACKET_LENGTH: number;
    readonly GROUP_MAX_GROUP_NAME_LENGTH: number;
    readonly GROUP_MAX_PASSWORD_LENGTH: number;
  };
}

export const addon = nativeAddon as Addon;

/**
 * Name error classes after their C enums. With the prefix `Tox_Err_`,
 * `FriendAddError` is for `Tox_Err_Friend_Add`.
 */
function byEnumName(prefix: string, classes: Record<string, ErrorClass>): [string, ErrorClass][] {
  return Object.entries(classes)
    .filter(([name]) => name !== "ToxError")
    .map(([name, error]) => [
      prefix + name.slice(0, -"Error".length).replace(/(?<!^)(?=[A-Z])/g, "_"),
      error,
    ]);
}

addon.set_errors(
  Object.fromEntries([...byEnumName("Tox_Err_", errors), ...byEnumName("Toxav_Err_", toxavErrors)])
);
