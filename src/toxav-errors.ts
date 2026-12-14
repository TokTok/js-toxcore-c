import { ToxError } from "./errors.ts";

export type NewErrorCode = "NULL" | "MALLOC" | "MULTIPLE";

/** Creating a ToxAV instance failed. */
export class NewError extends ToxError<NewErrorCode> {}

export type CallErrorCode =
  | "MALLOC"
  | "SYNC"
  | "FRIEND_NOT_FOUND"
  | "FRIEND_NOT_CONNECTED"
  | "FRIEND_ALREADY_IN_CALL"
  | "INVALID_BIT_RATE";

/** Calling a friend failed. */
export class CallError extends ToxError<CallErrorCode> {}

export type AnswerErrorCode =
  "SYNC" | "CODEC_INITIALIZATION" | "FRIEND_NOT_FOUND" | "FRIEND_NOT_CALLING" | "INVALID_BIT_RATE";

/** Answering a call failed. */
export class AnswerError extends ToxError<AnswerErrorCode> {}

export type CallControlErrorCode =
  "SYNC" | "FRIEND_NOT_FOUND" | "FRIEND_NOT_IN_CALL" | "INVALID_TRANSITION";

/** Controlling a call failed. */
export class CallControlError extends ToxError<CallControlErrorCode> {}

export type BitRateSetErrorCode =
  "SYNC" | "INVALID_BIT_RATE" | "FRIEND_NOT_FOUND" | "FRIEND_NOT_IN_CALL";

/** Setting a bit rate failed. */
export class BitRateSetError extends ToxError<BitRateSetErrorCode> {}

export type SendFrameErrorCode =
  | "NULL"
  | "FRIEND_NOT_FOUND"
  | "FRIEND_NOT_IN_CALL"
  | "SYNC"
  | "INVALID"
  | "PAYLOAD_TYPE_DISABLED"
  | "RTP_FAILED";

/** Sending an audio or video frame failed. */
export class SendFrameError extends ToxError<SendFrameErrorCode> {}
