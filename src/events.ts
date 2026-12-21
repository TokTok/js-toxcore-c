import { Conference, ConferencePeer, type ConferenceType } from "./conference.ts";
import { File, type FileControl } from "./file.ts";
import { Friend, type MessageType } from "./friend.ts";
import {
  Group,
  GroupPeer,
  type GroupPrivacyState,
  type GroupTopicLock,
  type GroupVoiceState,
} from "./group.ts";
import type { ToxHandle } from "./native.ts";

export type Connection = "NONE" | "TCP" | "UDP";

export type UserStatus = "NONE" | "AWAY" | "BUSY";

export type GroupExitType =
  "QUIT" | "TIMEOUT" | "DISCONNECTED" | "SELF_DISCONNECTED" | "KICK" | "SYNC_ERROR";

export type GroupJoinFail = "PEER_LIMIT" | "INVALID_PASSWORD" | "UNKNOWN";

export type GroupModEvent = "KICK" | "OBSERVER" | "USER" | "MODERATOR";

export interface SelfConnectionStatusEvent {
  type: "SELF_CONNECTION_STATUS";
  connectionStatus: Connection;
}

export interface FriendRequestEvent {
  type: "FRIEND_REQUEST";
  publicKey: Uint8Array;
  message: Uint8Array;
}

export interface FriendConnectionStatusEvent {
  type: "FRIEND_CONNECTION_STATUS";
  friend: Friend;
  connectionStatus: Connection;
}

export interface FriendLossyPacketEvent {
  type: "FRIEND_LOSSY_PACKET";
  friend: Friend;
  data: Uint8Array;
}

export interface FriendLosslessPacketEvent {
  type: "FRIEND_LOSSLESS_PACKET";
  friend: Friend;
  data: Uint8Array;
}

export interface FriendNameEvent {
  type: "FRIEND_NAME";
  friend: Friend;
  name: Uint8Array;
}

export interface FriendStatusEvent {
  type: "FRIEND_STATUS";
  friend: Friend;
  status: UserStatus;
}

export interface FriendStatusMessageEvent {
  type: "FRIEND_STATUS_MESSAGE";
  friend: Friend;
  message: Uint8Array;
}

export interface FriendMessageEvent {
  type: "FRIEND_MESSAGE";
  friend: Friend;
  messageType: MessageType;
  message: Uint8Array;
}

export interface FriendReadReceiptEvent {
  type: "FRIEND_READ_RECEIPT";
  friend: Friend;
  messageId: number;
}

export interface FriendTypingEvent {
  type: "FRIEND_TYPING";
  friend: Friend;
  typing: boolean;
}

export interface FileRecvEvent {
  type: "FILE_RECV";
  file: File;
  kind: number;
  fileSize: bigint;
  filename: Uint8Array;
}

export interface FileRecvControlEvent {
  type: "FILE_RECV_CONTROL";
  file: File;
  control: FileControl;
}

export interface FileRecvChunkEvent {
  type: "FILE_RECV_CHUNK";
  file: File;
  position: bigint;
  data: Uint8Array;
}

export interface FileChunkRequestEvent {
  type: "FILE_CHUNK_REQUEST";
  file: File;
  position: bigint;
  length: number;
}

export interface ConferenceInviteEvent {
  type: "CONFERENCE_INVITE";
  friend: Friend;
  conferenceType: ConferenceType;
  cookie: Uint8Array;
}

export interface ConferenceConnectedEvent {
  type: "CONFERENCE_CONNECTED";
  conference: Conference;
}

export interface ConferencePeerListChangedEvent {
  type: "CONFERENCE_PEER_LIST_CHANGED";
  conference: Conference;
}

export interface ConferencePeerNameEvent {
  type: "CONFERENCE_PEER_NAME";
  peer: ConferencePeer;
  name: Uint8Array;
}

export interface ConferenceTitleEvent {
  type: "CONFERENCE_TITLE";
  peer: ConferencePeer;
  title: Uint8Array;
}

export interface ConferenceMessageEvent {
  type: "CONFERENCE_MESSAGE";
  peer: ConferencePeer;
  messageType: MessageType;
  message: Uint8Array;
}

export interface GroupPeerNameEvent {
  type: "GROUP_PEER_NAME";
  peer: GroupPeer;
  name: Uint8Array;
}

export interface GroupPeerStatusEvent {
  type: "GROUP_PEER_STATUS";
  peer: GroupPeer;
  status: UserStatus;
}

export interface GroupTopicEvent {
  type: "GROUP_TOPIC";
  peer: GroupPeer;
  topic: Uint8Array;
}

export interface GroupPrivacyStateEvent {
  type: "GROUP_PRIVACY_STATE";
  group: Group;
  privacyState: GroupPrivacyState;
}

export interface GroupVoiceStateEvent {
  type: "GROUP_VOICE_STATE";
  group: Group;
  voiceState: GroupVoiceState;
}

export interface GroupTopicLockEvent {
  type: "GROUP_TOPIC_LOCK";
  group: Group;
  topicLock: GroupTopicLock;
}

export interface GroupPeerLimitEvent {
  type: "GROUP_PEER_LIMIT";
  group: Group;
  peerLimit: number;
}

export interface GroupPasswordEvent {
  type: "GROUP_PASSWORD";
  group: Group;
  password: Uint8Array;
}

export interface GroupMessageEvent {
  type: "GROUP_MESSAGE";
  peer: GroupPeer;
  messageType: MessageType;
  message: Uint8Array;
  messageId: number;
}

export interface GroupPrivateMessageEvent {
  type: "GROUP_PRIVATE_MESSAGE";
  peer: GroupPeer;
  messageType: MessageType;
  message: Uint8Array;
  messageId: number;
}

export interface GroupCustomPacketEvent {
  type: "GROUP_CUSTOM_PACKET";
  peer: GroupPeer;
  data: Uint8Array;
}

export interface GroupCustomPrivatePacketEvent {
  type: "GROUP_CUSTOM_PRIVATE_PACKET";
  peer: GroupPeer;
  data: Uint8Array;
}

export interface GroupInviteEvent {
  type: "GROUP_INVITE";
  friend: Friend;
  inviteData: Uint8Array;
  groupName: Uint8Array;
}

export interface GroupPeerJoinEvent {
  type: "GROUP_PEER_JOIN";
  peer: GroupPeer;
}

export interface GroupPeerExitEvent {
  type: "GROUP_PEER_EXIT";
  peer: GroupPeer;
  exitType: GroupExitType;
  name: Uint8Array;
  partMessage: Uint8Array;
}

export interface GroupSelfJoinEvent {
  type: "GROUP_SELF_JOIN";
  group: Group;
}

export interface GroupJoinFailEvent {
  type: "GROUP_JOIN_FAIL";
  group: Group;
  failType: GroupJoinFail;
}

export interface GroupModerationEvent {
  type: "GROUP_MODERATION";
  group: Group;
  source: GroupPeer;
  target: GroupPeer;
  modType: GroupModEvent;
}

/** An event. Use a `switch` on `type` to tell which. */
export type ToxEvent =
  | SelfConnectionStatusEvent
  | FriendRequestEvent
  | FriendConnectionStatusEvent
  | FriendLossyPacketEvent
  | FriendLosslessPacketEvent
  | FriendNameEvent
  | FriendStatusEvent
  | FriendStatusMessageEvent
  | FriendMessageEvent
  | FriendReadReceiptEvent
  | FriendTypingEvent
  | FileRecvEvent
  | FileRecvControlEvent
  | FileRecvChunkEvent
  | FileChunkRequestEvent
  | ConferenceInviteEvent
  | ConferenceConnectedEvent
  | ConferencePeerListChangedEvent
  | ConferencePeerNameEvent
  | ConferenceTitleEvent
  | ConferenceMessageEvent
  | GroupPeerNameEvent
  | GroupPeerStatusEvent
  | GroupTopicEvent
  | GroupPrivacyStateEvent
  | GroupVoiceStateEvent
  | GroupTopicLockEvent
  | GroupPeerLimitEvent
  | GroupPasswordEvent
  | GroupMessageEvent
  | GroupPrivateMessageEvent
  | GroupCustomPacketEvent
  | GroupCustomPrivatePacketEvent
  | GroupInviteEvent
  | GroupPeerJoinEvent
  | GroupPeerExitEvent
  | GroupSelfJoinEvent
  | GroupJoinFailEvent
  | GroupModerationEvent;

interface NativeFriend {
  friend_number: number;
  friend_public_key: Uint8Array;
}

// TODO(iphydf): Use the file serial once toxcore has one.
interface NativeFile extends NativeFriend {
  file_number: number;
  file_id: Uint8Array;
}

interface NativeConference {
  conference_number: number;
  conference_id: Uint8Array;
}

interface NativeConferencePeer extends NativeConference {
  peer_number: number;
  peer_public_key: Uint8Array;
}

interface NativeGroup {
  group_number: number;
  group_chat_id: Uint8Array;
}

interface NativeGroupPeer extends NativeGroup {
  peer_id: number;
  peer_public_key: Uint8Array;
}

/**
 * Union of native events with C names. `event` identifies the event type and
 * remaining fields match the C getters.
 */
export type NativeEvent =
  | { event: "SELF_CONNECTION_STATUS"; connection_status: Connection }
  | { event: "FRIEND_REQUEST"; public_key: Uint8Array; message: Uint8Array }
  | (NativeFriend &
      (
        | { event: "FRIEND_CONNECTION_STATUS"; connection_status: Connection }
        | { event: "FRIEND_LOSSY_PACKET"; data: Uint8Array }
        | { event: "FRIEND_LOSSLESS_PACKET"; data: Uint8Array }
        | { event: "FRIEND_NAME"; name: Uint8Array }
        | { event: "FRIEND_STATUS"; status: UserStatus }
        | { event: "FRIEND_STATUS_MESSAGE"; message: Uint8Array }
        | { event: "FRIEND_MESSAGE"; type: MessageType; message: Uint8Array }
        | { event: "FRIEND_READ_RECEIPT"; message_id: number }
        | { event: "FRIEND_TYPING"; typing: boolean }
        | { event: "CONFERENCE_INVITE"; type: ConferenceType; cookie: Uint8Array }
        | { event: "GROUP_INVITE"; invite_data: Uint8Array; group_name: Uint8Array }
      ))
  | (NativeFile &
      (
        | { event: "FILE_RECV"; kind: number; file_size: bigint; filename: Uint8Array }
        | { event: "FILE_RECV_CONTROL"; control: FileControl }
        | { event: "FILE_RECV_CHUNK"; position: bigint; data: Uint8Array }
        | { event: "FILE_CHUNK_REQUEST"; position: bigint; length: number }
      ))
  | (NativeConference & { event: "CONFERENCE_CONNECTED" | "CONFERENCE_PEER_LIST_CHANGED" })
  | (NativeConferencePeer &
      (
        | { event: "CONFERENCE_PEER_NAME"; name: Uint8Array }
        | { event: "CONFERENCE_TITLE"; title: Uint8Array }
        | { event: "CONFERENCE_MESSAGE"; type: MessageType; message: Uint8Array }
      ))
  | (NativeGroup &
      (
        | { event: "GROUP_PRIVACY_STATE"; privacy_state: GroupPrivacyState }
        | { event: "GROUP_VOICE_STATE"; voice_state: GroupVoiceState }
        | { event: "GROUP_TOPIC_LOCK"; topic_lock: GroupTopicLock }
        | { event: "GROUP_PEER_LIMIT"; peer_limit: number }
        | { event: "GROUP_PASSWORD"; password: Uint8Array }
        | { event: "GROUP_SELF_JOIN" }
        | { event: "GROUP_JOIN_FAIL"; fail_type: GroupJoinFail }
        | {
            event: "GROUP_MODERATION";
            source_peer_id: number;
            source_peer_public_key: Uint8Array;
            target_peer_id: number;
            target_peer_public_key: Uint8Array;
            mod_type: GroupModEvent;
          }
      ))
  | (NativeGroupPeer &
      (
        | { event: "GROUP_PEER_NAME"; name: Uint8Array }
        | { event: "GROUP_PEER_STATUS"; status: UserStatus }
        | { event: "GROUP_TOPIC"; topic: Uint8Array }
        | {
            event: "GROUP_MESSAGE" | "GROUP_PRIVATE_MESSAGE";
            message_type: MessageType;
            message: Uint8Array;
            message_id: number;
          }
        | { event: "GROUP_CUSTOM_PACKET" | "GROUP_CUSTOM_PRIVATE_PACKET"; data: Uint8Array }
        | { event: "GROUP_PEER_JOIN" }
        | {
            event: "GROUP_PEER_EXIT";
            exit_type: GroupExitType;
            name: Uint8Array;
            part_message: Uint8Array;
          }
      ))
  | { event: "OTHER" };

/**
 * Convert a native event, or return `undefined` if this package doesn't know
 * it yet. A friend in the event keeps the key C recorded with it, which stays
 * right after a delete.
 */
export function toxEvent(tox: ToxHandle, e: NativeEvent): ToxEvent | undefined {
  const friend = (f: NativeFriend) => new Friend(tox, f.friend_number, f.friend_public_key);
  const file = (f: NativeFile) => new File(tox, friend(f), f.file_number, f.file_id);
  const conference = (c: NativeConference) =>
    new Conference(tox, c.conference_number, c.conference_id);
  const conferencePeer = (p: NativeConferencePeer) =>
    new ConferencePeer(tox, conference(p), p.peer_number, p.peer_public_key);
  const group = (g: NativeGroup) => new Group(tox, g.group_number, g.group_chat_id);
  const groupPeer = (p: NativeGroupPeer) =>
    new GroupPeer(tox, group(p), p.peer_id, p.peer_public_key);
  switch (e.event) {
    case "SELF_CONNECTION_STATUS":
      return { type: e.event, connectionStatus: e.connection_status };
    case "FRIEND_REQUEST":
      return { type: e.event, publicKey: e.public_key, message: e.message };
    case "FRIEND_CONNECTION_STATUS":
      return { type: e.event, friend: friend(e), connectionStatus: e.connection_status };
    case "FRIEND_LOSSY_PACKET":
    case "FRIEND_LOSSLESS_PACKET":
      return { type: e.event, friend: friend(e), data: e.data };
    case "FRIEND_NAME":
      return { type: e.event, friend: friend(e), name: e.name };
    case "FRIEND_STATUS":
      return { type: e.event, friend: friend(e), status: e.status };
    case "FRIEND_STATUS_MESSAGE":
      return { type: e.event, friend: friend(e), message: e.message };
    case "FRIEND_MESSAGE":
      return { type: e.event, friend: friend(e), messageType: e.type, message: e.message };
    case "FRIEND_READ_RECEIPT":
      return { type: e.event, friend: friend(e), messageId: e.message_id };
    case "FRIEND_TYPING":
      return { type: e.event, friend: friend(e), typing: e.typing };
    case "FILE_RECV":
      return {
        type: e.event,
        file: file(e),
        kind: e.kind,
        fileSize: e.file_size,
        filename: e.filename,
      };
    case "FILE_RECV_CONTROL":
      return { type: e.event, file: file(e), control: e.control };
    case "FILE_RECV_CHUNK":
      return { type: e.event, file: file(e), position: e.position, data: e.data };
    case "FILE_CHUNK_REQUEST":
      return { type: e.event, file: file(e), position: e.position, length: e.length };
    case "CONFERENCE_INVITE":
      return { type: e.event, friend: friend(e), conferenceType: e.type, cookie: e.cookie };
    case "CONFERENCE_CONNECTED":
    case "CONFERENCE_PEER_LIST_CHANGED":
      return { type: e.event, conference: conference(e) };
    case "CONFERENCE_PEER_NAME":
      return { type: e.event, peer: conferencePeer(e), name: e.name };
    case "CONFERENCE_TITLE":
      return { type: e.event, peer: conferencePeer(e), title: e.title };
    case "CONFERENCE_MESSAGE":
      return { type: e.event, peer: conferencePeer(e), messageType: e.type, message: e.message };
    case "GROUP_PEER_NAME":
      return { type: e.event, peer: groupPeer(e), name: e.name };
    case "GROUP_PEER_STATUS":
      return { type: e.event, peer: groupPeer(e), status: e.status };
    case "GROUP_TOPIC":
      return { type: e.event, peer: groupPeer(e), topic: e.topic };
    case "GROUP_PRIVACY_STATE":
      return { type: e.event, group: group(e), privacyState: e.privacy_state };
    case "GROUP_VOICE_STATE":
      return { type: e.event, group: group(e), voiceState: e.voice_state };
    case "GROUP_TOPIC_LOCK":
      return { type: e.event, group: group(e), topicLock: e.topic_lock };
    case "GROUP_PEER_LIMIT":
      return { type: e.event, group: group(e), peerLimit: e.peer_limit };
    case "GROUP_PASSWORD":
      return { type: e.event, group: group(e), password: e.password };
    case "GROUP_MESSAGE":
    case "GROUP_PRIVATE_MESSAGE":
      return {
        type: e.event,
        peer: groupPeer(e),
        messageType: e.message_type,
        message: e.message,
        messageId: e.message_id,
      };
    case "GROUP_CUSTOM_PACKET":
    case "GROUP_CUSTOM_PRIVATE_PACKET":
      return { type: e.event, peer: groupPeer(e), data: e.data };
    case "GROUP_INVITE":
      return {
        type: e.event,
        friend: friend(e),
        inviteData: e.invite_data,
        groupName: e.group_name,
      };
    case "GROUP_PEER_JOIN":
      return { type: e.event, peer: groupPeer(e) };
    case "GROUP_PEER_EXIT":
      return {
        type: e.event,
        peer: groupPeer(e),
        exitType: e.exit_type,
        name: e.name,
        partMessage: e.part_message,
      };
    case "GROUP_SELF_JOIN":
      return { type: e.event, group: group(e) };
    case "GROUP_JOIN_FAIL":
      return { type: e.event, group: group(e), failType: e.fail_type };
    case "GROUP_MODERATION": {
      const g = group(e);
      return {
        type: e.event,
        group: g,
        source: new GroupPeer(tox, g, e.source_peer_id, e.source_peer_public_key),
        target: new GroupPeer(tox, g, e.target_peer_id, e.target_peer_public_key),
        modType: e.mod_type,
      };
    }
    default:
      return undefined;
  }
}
