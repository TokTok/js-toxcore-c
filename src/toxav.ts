import type { ToxError } from "./errors.ts";
import { Friend } from "./friend.ts";
import { addon, type AVHandle, type ToxHandle } from "./native.ts";
import { sleep } from "./sleep.ts";
import { handleOf, isDisposed, type Tox } from "./tox.ts";
import {
  AnswerError,
  BitRateSetError,
  CallControlError,
  CallError,
  SendFrameError,
} from "./toxav-errors.ts";

export * from "./toxav-errors.ts";

export type CallControl =
  "RESUME" | "PAUSE" | "CANCEL" | "MUTE_AUDIO" | "UNMUTE_AUDIO" | "HIDE_VIDEO" | "SHOW_VIDEO";

/**
 * The activities of a friend in a call. `ERROR` and `FINISHED` end the call and come
 * alone. The rest are what the friend sends (`SENDING_A` for audio,
 * `SENDING_V` for video) and accepts. None of them means the call is paused.
 */
export type FriendCallState =
  "ERROR" | "FINISHED" | "SENDING_A" | "SENDING_V" | "ACCEPTING_A" | "ACCEPTING_V";

/**
 * A friend is calling. Use `answer()` to take the call, or
 * `callControl(friend, "CANCEL")` to reject it.
 */
export interface CallEvent {
  type: "CALL";
  friend: Friend;
  audioEnabled: boolean;
  videoEnabled: boolean;
}

export interface CallStateEvent {
  type: "CALL_STATE";
  friend: Friend;
  state: ReadonlySet<FriendCallState>;
}

/** The network is too busy for the bit rate. This is the highest it suggests, in kbit/s. */
export interface AudioBitRateEvent {
  type: "AUDIO_BIT_RATE";
  friend: Friend;
  audioBitRate: number;
}

/** The network is too busy for the bit rate. This is the highest it suggests, in kbit/s. */
export interface VideoBitRateEvent {
  type: "VIDEO_BIT_RATE";
  friend: Friend;
  videoBitRate: number;
}

/** An audio frame from a friend. `audioSendFrame()` documents the sample order. */
export interface AudioReceiveFrameEvent {
  type: "AUDIO_RECEIVE_FRAME";
  friend: Friend;
  pcm: Int16Array;
  channels: number;
  samplingRate: number;
}

/**
 * A planar YUV420 frame. The rows have no padding: `y` has `width * height`
 * bytes, and `u` and `v` have `((width + 1) / 2) * ((height + 1) / 2)`.
 */
export interface VideoReceiveFrameEvent {
  type: "VIDEO_RECEIVE_FRAME";
  friend: Friend;
  width: number;
  height: number;
  y: Uint8Array;
  u: Uint8Array;
  v: Uint8Array;
}

export type ToxAVEvent =
  | CallEvent
  | CallStateEvent
  | AudioBitRateEvent
  | VideoBitRateEvent
  | AudioReceiveFrameEvent
  | VideoReceiveFrameEvent;

/** @internal Native events, with C names like those of `NativeEvent`. */
export type NativeAVEvent = { friend_number: number; friend_public_key: Uint8Array } & (
  | { event: "CALL"; audio_enabled: boolean; video_enabled: boolean }
  | { event: "CALL_STATE"; state: FriendCallState[] }
  | { event: "AUDIO_BIT_RATE" | "VIDEO_BIT_RATE"; bit_rate: number }
  | { event: "AUDIO_RECEIVE_FRAME"; pcm: Int16Array; channels: number; sampling_rate: number }
  | {
      event: "VIDEO_RECEIVE_FRAME";
      width: number;
      height: number;
      y: Uint8Array;
      u: Uint8Array;
      v: Uint8Array;
    }
);

/**
 * Audio and video calls with the friends of a Tox. A Tox has at most one
 * ToxAV. Events from calls can arrive during Tox iterations, so iterate both.
 * `iterate()` returns all of them.
 *
 * `using` disposes of the ToxAV at the end of the scope, as does disposing of
 * the Tox. After that, everything but disposing again throws an error with
 * the code `ERR_USE_AFTER_CLOSE`.
 */
export class ToxAV implements Disposable {
  readonly #owner: Tox;
  readonly #tox: ToxHandle;
  readonly #handle: AVHandle;
  #disposed = false;

  /** @throws {NewError} */
  constructor(tox: Tox) {
    this.#owner = tox;
    this.#tox = handleOf(tox);
    this.#handle = addon.toxav_new(this.#tox);
  }

  /** Check whether this ToxAV is disposed, directly or with the Tox. */
  get #closed(): boolean {
    return this.#disposed || isDisposed(this.#owner);
  }

  /** The time to wait before the next `iterate()`, in milliseconds. */
  get iterationInterval(): number {
    return addon.toxav_iteration_interval(this.#handle);
  }

  /** Decode incoming frames and return events since the previous `iterate()` call. */
  iterate(): ToxAVEvent[] {
    return addon.toxav_iterate(this.#handle).map((e) => {
      const friend = new Friend(this.#tox, e.friend_number, e.friend_public_key);
      switch (e.event) {
        case "CALL":
          return {
            type: e.event,
            friend,
            audioEnabled: e.audio_enabled,
            videoEnabled: e.video_enabled,
          };
        case "CALL_STATE":
          return { type: e.event, friend, state: new Set(e.state) };
        case "AUDIO_BIT_RATE":
          return { type: e.event, friend, audioBitRate: e.bit_rate };
        case "VIDEO_BIT_RATE":
          return { type: e.event, friend, videoBitRate: e.bit_rate };
        case "AUDIO_RECEIVE_FRAME":
          return {
            type: e.event,
            friend,
            pcm: e.pcm,
            channels: e.channels,
            samplingRate: e.sampling_rate,
          };
        case "VIDEO_RECEIVE_FRAME":
          return {
            type: e.event,
            friend,
            width: e.width,
            height: e.height,
            y: e.y,
            u: e.u,
            v: e.v,
          };
      }
    });
  }

  /**
   * Iterate forever, `iterationInterval` apart, and yield the events. Disposing
   * of the ToxAV or the Tox ends the iteration.
   */
  async *events(): AsyncGenerator<ToxAVEvent, void, undefined> {
    while (!this.#closed) {
      for (const event of this.iterate()) {
        yield event;
        if (this.#closed) {
          return;
        }
      }
      await sleep(this.iterationInterval);
    }
  }

  /** Throw the `FRIEND_NOT_FOUND` error unless the friend is still one of this Tox. */
  #check(
    friend: Friend,
    error: new (code: "FRIEND_NOT_FOUND", operation: string) => ToxError,
    operation: string
  ): number {
    if (!friend.isOf(this.#tox) || !friend.exists) {
      throw new error("FRIEND_NOT_FOUND", operation);
    }
    return friend.number;
  }

  /**
   * Call a friend. The bit rates are in kbit/s, and 0 leaves audio or video
   * out of the call.
   *
   * @throws {CallError}
   */
  call(friend: Friend, audioBitRate: number, videoBitRate: number): void {
    const number = this.#check(friend, CallError, "toxav_call");
    addon.toxav_call(this.#handle, number, audioBitRate, videoBitRate);
  }

  /**
   * Answer a call from a friend. The bit rates are in kbit/s, and 0 leaves
   * audio or video out of the call.
   *
   * @throws {AnswerError}
   */
  answer(friend: Friend, audioBitRate: number, videoBitRate: number): void {
    const number = this.#check(friend, AnswerError, "toxav_answer");
    addon.toxav_answer(this.#handle, number, audioBitRate, videoBitRate);
  }

  /** @throws {CallControlError} */
  callControl(friend: Friend, control: CallControl): void {
    const number = this.#check(friend, CallControlError, "toxav_call_control");
    addon.toxav_call_control(this.#handle, number, control);
  }

  /**
   * Set the audio bit rate of a call, in kbit/s. 0 stops sending audio.
   *
   * @throws {BitRateSetError}
   */
  audioSetBitRate(friend: Friend, bitRate: number): void {
    const number = this.#check(friend, BitRateSetError, "toxav_audio_set_bit_rate");
    addon.toxav_audio_set_bit_rate(this.#handle, number, bitRate);
  }

  /**
   * Set the video bit rate of a call, in kbit/s. 0 stops sending video.
   *
   * @throws {BitRateSetError}
   */
  videoSetBitRate(friend: Friend, bitRate: number): void {
    const number = this.#check(friend, BitRateSetError, "toxav_video_set_bit_rate");
    addon.toxav_video_set_bit_rate(this.#handle, number, bitRate);
  }

  /**
   * Send an audio frame. The samples alternate between the channels: left,
   * right, left, right for stereo. A frame is 2.5, 5, 10, 20, 40 or 60 ms long,
   * and the sampling rate is 8000, 12000, 16000, 24000 or 48000.
   *
   * @throws {SendFrameError}
   * @throws {RangeError} if the channels don't all have the same number of samples.
   */
  audioSendFrame(friend: Friend, pcm: Int16Array, channels: number, samplingRate: number): void {
    const number = this.#check(friend, SendFrameError, "toxav_audio_send_frame");
    addon.toxav_audio_send_frame(this.#handle, number, pcm, channels, samplingRate);
  }

  /**
   * Send a planar YUV420 frame. `y` has `width * height` bytes, and `u` and
   * `v` have `(width / 2) * (height / 2)`, rounded down.
   *
   * @throws {SendFrameError}
   * @throws {RangeError} if a plane has the wrong size.
   */
  videoSendFrame(
    friend: Friend,
    width: number,
    height: number,
    y: Uint8Array,
    u: Uint8Array,
    v: Uint8Array
  ): void {
    const number = this.#check(friend, SendFrameError, "toxav_video_send_frame");
    addon.toxav_video_send_frame(this.#handle, number, width, height, y, u, v);
  }

  [Symbol.dispose](): void {
    this.#disposed = true;
    addon.toxav_kill(this.#handle);
  }
}
