/**
 * An error from a toxcore function. Each function has a subclass with the
 * error codes of that function. TypeScript can check that a `switch` on `code`
 * handles every one.
 */
export class ToxError<Code extends string = string> extends Error {
  /** The C error code without the enum prefix: `PORT_ALLOC`. */
  readonly code: Code;
  /** The C function that failed: `tox_new`. */
  readonly operation: string;

  constructor(code: Code, operation: string) {
    super(`${operation}: ${code}`);
    this.name = new.target.name;
    this.code = code;
    this.operation = operation;
  }
}

export type NewErrorCode =
  | "NULL"
  | "MALLOC"
  | "PORT_ALLOC"
  | "PROXY_BAD_TYPE"
  | "PROXY_BAD_HOST"
  | "PROXY_BAD_PORT"
  | "PROXY_NOT_FOUND"
  | "LOAD_ENCRYPTED"
  | "LOAD_BAD_FORMAT";

/** Creating a Tox instance failed. */
export class NewError extends ToxError<NewErrorCode> {}

export type OptionsNewErrorCode = "MALLOC";

/** Allocating the options of a new Tox instance failed. */
export class OptionsNewError extends ToxError<OptionsNewErrorCode> {}

export type GetPortErrorCode = "NOT_BOUND";

/** Getting a port failed. */
export class GetPortError extends ToxError<GetPortErrorCode> {}

export type FriendAddErrorCode =
  | "NULL"
  | "TOO_LONG"
  | "NO_MESSAGE"
  | "OWN_KEY"
  | "ALREADY_SENT"
  | "BAD_CHECKSUM"
  | "SET_NEW_NOSPAM"
  | "MALLOC";

/** Adding a friend failed. */
export class FriendAddError extends ToxError<FriendAddErrorCode> {}

export type FriendDeleteErrorCode = "FRIEND_NOT_FOUND";

/** Deleting a friend failed. */
export class FriendDeleteError extends ToxError<FriendDeleteErrorCode> {}

export type FriendByPublicKeyErrorCode = "NULL" | "NOT_FOUND";

/** Looking up a friend by public key failed. */
export class FriendByPublicKeyError extends ToxError<FriendByPublicKeyErrorCode> {}

export type FriendGetPublicKeyErrorCode = "FRIEND_NOT_FOUND";

/** Getting the public key of a friend failed. */
export class FriendGetPublicKeyError extends ToxError<FriendGetPublicKeyErrorCode> {}

export type FriendQueryErrorCode = "TOO_SMALL" | "FRIEND_NOT_FOUND";

/** Getting something about a friend failed. */
export class FriendQueryError extends ToxError<FriendQueryErrorCode> {}

export type FriendSendMessageErrorCode =
  "NULL" | "FRIEND_NOT_FOUND" | "FRIEND_NOT_CONNECTED" | "SENDQ" | "TOO_LONG" | "EMPTY";

/** Sending a message to a friend failed. */
export class FriendSendMessageError extends ToxError<FriendSendMessageErrorCode> {}

export type BootstrapErrorCode = "NULL" | "BAD_HOST" | "BAD_PORT";

/** Adding a bootstrap node or TCP relay failed. */
export class BootstrapError extends ToxError<BootstrapErrorCode> {}

export type EventsIterateErrorCode = "MALLOC";

/** Collecting the events failed. */
export class EventsIterateError extends ToxError<EventsIterateErrorCode> {}

export type SetInfoErrorCode = "NULL" | "TOO_LONG";

/** Setting the name or status message failed. */
export class SetInfoError extends ToxError<SetInfoErrorCode> {}

export type SetTypingErrorCode = "FRIEND_NOT_FOUND";

/** Telling a friend we're typing failed. */
export class SetTypingError extends ToxError<SetTypingErrorCode> {}

export type FriendGetLastOnlineErrorCode = "FRIEND_NOT_FOUND";

/** Getting when a friend was last online failed. */
export class FriendGetLastOnlineError extends ToxError<FriendGetLastOnlineErrorCode> {}

export type FriendCustomPacketErrorCode =
  "NULL" | "FRIEND_NOT_FOUND" | "FRIEND_NOT_CONNECTED" | "INVALID" | "EMPTY" | "TOO_LONG" | "SENDQ";

/** Sending a custom packet to a friend failed. */
export class FriendCustomPacketError extends ToxError<FriendCustomPacketErrorCode> {}

export type FileControlErrorCode =
  | "FRIEND_NOT_FOUND"
  | "FRIEND_NOT_CONNECTED"
  | "NOT_FOUND"
  | "NOT_PAUSED"
  | "DENIED"
  | "ALREADY_PAUSED"
  | "SENDQ";

/** Controlling a file transfer failed. */
export class FileControlError extends ToxError<FileControlErrorCode> {}

export type FileSeekErrorCode =
  | "FRIEND_NOT_FOUND"
  | "FRIEND_NOT_CONNECTED"
  | "NOT_FOUND"
  | "DENIED"
  | "INVALID_POSITION"
  | "SENDQ";

/** Seeking in an incoming file failed. */
export class FileSeekError extends ToxError<FileSeekErrorCode> {}

export type FileGetErrorCode = "NULL" | "FRIEND_NOT_FOUND" | "NOT_FOUND";

/** Getting the id of a file failed. */
export class FileGetError extends ToxError<FileGetErrorCode> {}

export type FileSendErrorCode =
  "NULL" | "FRIEND_NOT_FOUND" | "FRIEND_NOT_CONNECTED" | "NAME_TOO_LONG" | "TOO_MANY";

/** Starting a file transfer failed. */
export class FileSendError extends ToxError<FileSendErrorCode> {}

export type FileSendChunkErrorCode =
  | "NULL"
  | "FRIEND_NOT_FOUND"
  | "FRIEND_NOT_CONNECTED"
  | "NOT_FOUND"
  | "NOT_TRANSFERRING"
  | "INVALID_LENGTH"
  | "SENDQ"
  | "WRONG_POSITION";

/** Sending a chunk of a file failed. */
export class FileSendChunkError extends ToxError<FileSendChunkErrorCode> {}

export type FileByIdErrorCode = "NULL" | "FRIEND_NOT_FOUND" | "NOT_FOUND";

/** Looking up a file by id failed. */
export class FileByIdError extends ToxError<FileByIdErrorCode> {}

export type ConferenceNewErrorCode = "INIT";

/** Creating a conference failed. */
export class ConferenceNewError extends ToxError<ConferenceNewErrorCode> {}

export type ConferenceDeleteErrorCode = "CONFERENCE_NOT_FOUND";

/** Deleting a conference failed. */
export class ConferenceDeleteError extends ToxError<ConferenceDeleteErrorCode> {}

export type ConferencePeerQueryErrorCode =
  "CONFERENCE_NOT_FOUND" | "PEER_NOT_FOUND" | "NO_CONNECTION" | "TOO_SMALL";

/** Getting something about a conference peer failed. */
export class ConferencePeerQueryError extends ToxError<ConferencePeerQueryErrorCode> {}

export type ConferenceSetMaxOfflineErrorCode = "CONFERENCE_NOT_FOUND";

/** Setting the number of offline peers to keep failed. */
export class ConferenceSetMaxOfflineError extends ToxError<ConferenceSetMaxOfflineErrorCode> {}

export type ConferenceInviteErrorCode =
  "CONFERENCE_NOT_FOUND" | "FAIL_SEND" | "NO_CONNECTION" | "FRIEND_NOT_FOUND";

/** Inviting a friend to a conference failed. */
export class ConferenceInviteError extends ToxError<ConferenceInviteErrorCode> {}

export type ConferenceJoinErrorCode =
  | "INVALID_LENGTH"
  | "WRONG_TYPE"
  | "FRIEND_NOT_FOUND"
  | "DUPLICATE"
  | "INIT_FAIL"
  | "FAIL_SEND"
  | "NULL";

/** Joining a conference failed. */
export class ConferenceJoinError extends ToxError<ConferenceJoinErrorCode> {}

export type ConferenceSendMessageErrorCode =
  "CONFERENCE_NOT_FOUND" | "TOO_LONG" | "NO_CONNECTION" | "FAIL_SEND";

/** Sending a message to a conference failed. */
export class ConferenceSendMessageError extends ToxError<ConferenceSendMessageErrorCode> {}

export type ConferenceTitleErrorCode =
  "CONFERENCE_NOT_FOUND" | "INVALID_LENGTH" | "FAIL_SEND" | "TOO_SMALL";

/** Getting or setting the title of a conference failed. */
export class ConferenceTitleError extends ToxError<ConferenceTitleErrorCode> {}

export type ConferenceGetTypeErrorCode = "CONFERENCE_NOT_FOUND";

/** Getting the type of a conference failed. */
export class ConferenceGetTypeError extends ToxError<ConferenceGetTypeErrorCode> {}

export type ConferenceGetIdErrorCode = "CONFERENCE_NOT_FOUND";

/** Getting the id of a conference failed. */
export class ConferenceGetIdError extends ToxError<ConferenceGetIdErrorCode> {}

export type ConferenceByIdErrorCode = "NULL" | "NOT_FOUND";

/** Looking up a conference by id failed. */
export class ConferenceByIdError extends ToxError<ConferenceByIdErrorCode> {}

export type GroupNewErrorCode = "TOO_LONG" | "EMPTY" | "INIT" | "STATE" | "ANNOUNCE";

/** Creating a group failed. */
export class GroupNewError extends ToxError<GroupNewErrorCode> {}

export type GroupJoinErrorCode =
  "INIT" | "BAD_CHAT_ID" | "EMPTY" | "TOO_LONG" | "PASSWORD" | "CORE";

/** Joining a group failed. */
export class GroupJoinError extends ToxError<GroupJoinErrorCode> {}

export type GroupIsConnectedErrorCode = "GROUP_NOT_FOUND";

/** The group connection check failed. */
export class GroupIsConnectedError extends ToxError<GroupIsConnectedErrorCode> {}

export type GroupDisconnectErrorCode = "GROUP_NOT_FOUND" | "ALREADY_DISCONNECTED";

/** Group disconnect failed. */
export class GroupDisconnectError extends ToxError<GroupDisconnectErrorCode> {}

export type GroupLeaveErrorCode = "GROUP_NOT_FOUND" | "TOO_LONG" | "FAIL_SEND";

/** Leaving a group failed. */
export class GroupLeaveError extends ToxError<GroupLeaveErrorCode> {}

export type GroupSelfQueryErrorCode = "GROUP_NOT_FOUND" | "TOO_SMALL";

/** Getting something about us in a group failed. */
export class GroupSelfQueryError extends ToxError<GroupSelfQueryErrorCode> {}

export type GroupSelfNameSetErrorCode = "GROUP_NOT_FOUND" | "TOO_LONG" | "INVALID" | "FAIL_SEND";

/** Setting the self name in a group failed. */
export class GroupSelfNameSetError extends ToxError<GroupSelfNameSetErrorCode> {}

export type GroupSelfStatusSetErrorCode = "GROUP_NOT_FOUND" | "FAIL_SEND";

/** Setting the self status in a group failed. */
export class GroupSelfStatusSetError extends ToxError<GroupSelfStatusSetErrorCode> {}

export type GroupPeerQueryErrorCode = "GROUP_NOT_FOUND" | "PEER_NOT_FOUND" | "TOO_SMALL";

/** Getting something about a group peer failed. */
export class GroupPeerQueryError extends ToxError<GroupPeerQueryErrorCode> {}

export type GroupStateQueryErrorCode = "GROUP_NOT_FOUND" | "TOO_SMALL";

/** Getting something about a group failed. */
export class GroupStateQueryError extends ToxError<GroupStateQueryErrorCode> {}

export type GroupTopicSetErrorCode =
  "GROUP_NOT_FOUND" | "TOO_LONG" | "PERMISSIONS" | "FAIL_CREATE" | "FAIL_SEND" | "DISCONNECTED";

/** Setting the topic of a group failed. */
export class GroupTopicSetError extends ToxError<GroupTopicSetErrorCode> {}

export type GroupByIdErrorCode = "NULL" | "NOT_FOUND";

/** Looking up a group by chat id failed. */
export class GroupByIdError extends ToxError<GroupByIdErrorCode> {}

export type GroupSendMessageErrorCode =
  | "GROUP_NOT_FOUND"
  | "TOO_LONG"
  | "EMPTY"
  | "BAD_TYPE"
  | "PERMISSIONS"
  | "FAIL_SEND"
  | "DISCONNECTED";

/** Sending a message to a group failed. */
export class GroupSendMessageError extends ToxError<GroupSendMessageErrorCode> {}

export type GroupSendPrivateMessageErrorCode =
  | "GROUP_NOT_FOUND"
  | "PEER_NOT_FOUND"
  | "TOO_LONG"
  | "EMPTY"
  | "BAD_TYPE"
  | "PERMISSIONS"
  | "FAIL_SEND"
  | "DISCONNECTED";

/** Sending a private message to a group peer failed. */
export class GroupSendPrivateMessageError extends ToxError<GroupSendPrivateMessageErrorCode> {}

export type GroupSendCustomPacketErrorCode =
  "GROUP_NOT_FOUND" | "TOO_LONG" | "EMPTY" | "DISCONNECTED" | "FAIL_SEND";

/** Sending a custom packet to a group failed. */
export class GroupSendCustomPacketError extends ToxError<GroupSendCustomPacketErrorCode> {}

export type GroupSendCustomPrivatePacketErrorCode =
  "GROUP_NOT_FOUND" | "TOO_LONG" | "EMPTY" | "PEER_NOT_FOUND" | "FAIL_SEND" | "DISCONNECTED";

/** Sending a custom packet to a group peer failed. */
export class GroupSendCustomPrivatePacketError extends ToxError<GroupSendCustomPrivatePacketErrorCode> {}

export type GroupInviteFriendErrorCode =
  "GROUP_NOT_FOUND" | "FRIEND_NOT_FOUND" | "INVITE_FAIL" | "FAIL_SEND" | "DISCONNECTED";

/** Inviting a friend to a group failed. */
export class GroupInviteFriendError extends ToxError<GroupInviteFriendErrorCode> {}

export type GroupInviteAcceptErrorCode =
  | "BAD_INVITE"
  | "INIT_FAILED"
  | "TOO_LONG"
  | "EMPTY"
  | "PASSWORD"
  | "FRIEND_NOT_FOUND"
  | "FAIL_SEND"
  | "NULL";

/** Accepting a group invite failed. */
export class GroupInviteAcceptError extends ToxError<GroupInviteAcceptErrorCode> {}

export type GroupSetPasswordErrorCode =
  "GROUP_NOT_FOUND" | "PERMISSIONS" | "TOO_LONG" | "FAIL_SEND" | "MALLOC" | "DISCONNECTED";

/** Setting the password of a group failed. */
export class GroupSetPasswordError extends ToxError<GroupSetPasswordErrorCode> {}

export type GroupSetTopicLockErrorCode =
  "GROUP_NOT_FOUND" | "INVALID" | "PERMISSIONS" | "FAIL_SET" | "FAIL_SEND" | "DISCONNECTED";

/** Setting the topic lock of a group failed. */
export class GroupSetTopicLockError extends ToxError<GroupSetTopicLockErrorCode> {}

export type GroupSetVoiceStateErrorCode =
  "GROUP_NOT_FOUND" | "PERMISSIONS" | "FAIL_SET" | "FAIL_SEND" | "DISCONNECTED";

/** Setting who may speak in a group failed. */
export class GroupSetVoiceStateError extends ToxError<GroupSetVoiceStateErrorCode> {}

export type GroupSetPrivacyStateErrorCode =
  "GROUP_NOT_FOUND" | "PERMISSIONS" | "FAIL_SET" | "FAIL_SEND" | "DISCONNECTED";

/** Setting the privacy state of a group failed. */
export class GroupSetPrivacyStateError extends ToxError<GroupSetPrivacyStateErrorCode> {}

export type GroupSetPeerLimitErrorCode =
  "GROUP_NOT_FOUND" | "PERMISSIONS" | "FAIL_SET" | "FAIL_SEND" | "DISCONNECTED";

/** Setting the peer limit of a group failed. */
export class GroupSetPeerLimitError extends ToxError<GroupSetPeerLimitErrorCode> {}

export type GroupSetIgnoreErrorCode = "GROUP_NOT_FOUND" | "PEER_NOT_FOUND" | "SELF";

/** Ignoring a group peer failed. */
export class GroupSetIgnoreError extends ToxError<GroupSetIgnoreErrorCode> {}

export type GroupSetRoleErrorCode =
  "GROUP_NOT_FOUND" | "PEER_NOT_FOUND" | "PERMISSIONS" | "ASSIGNMENT" | "FAIL_ACTION" | "SELF";

/** Setting the role of a group peer failed. */
export class GroupSetRoleError extends ToxError<GroupSetRoleErrorCode> {}

export type GroupKickPeerErrorCode =
  "GROUP_NOT_FOUND" | "PEER_NOT_FOUND" | "PERMISSIONS" | "FAIL_ACTION" | "FAIL_SEND" | "SELF";

/** Kicking a group peer failed. */
export class GroupKickPeerError extends ToxError<GroupKickPeerErrorCode> {}

export type KeyDerivationErrorCode = "NULL" | "FAILED";

/** Deriving a key from a passphrase failed. */
export class KeyDerivationError extends ToxError<KeyDerivationErrorCode> {}

export type EncryptionErrorCode = "NULL" | "KEY_DERIVATION_FAILED" | "FAILED";

/** Encrypting data failed. */
export class EncryptionError extends ToxError<EncryptionErrorCode> {}

export type DecryptionErrorCode =
  "NULL" | "INVALID_LENGTH" | "BAD_FORMAT" | "KEY_DERIVATION_FAILED" | "FAILED";

/** Decrypting data failed. A wrong passphrase gives `FAILED`. */
export class DecryptionError extends ToxError<DecryptionErrorCode> {}

export type GetSaltErrorCode = "NULL" | "BAD_FORMAT";

/** Reading the salt of encrypted data failed. */
export class GetSaltError extends ToxError<GetSaltErrorCode> {}
