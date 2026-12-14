import type { Friend, Tox } from "js-toxcore-c";
import {
  AnswerError,
  BitRateSetError,
  CallControlError,
  CallError,
  SendFrameError,
  ToxAV,
  type ToxAVEvent,
} from "js-toxcore-c/toxav";

import { Observable } from "./model.ts";
import type { CallNote } from "./store.ts";

/** A planar YUV 4:2:0 frame with no padding between rows. */
export interface Frame {
  readonly width: number;
  readonly height: number;
  readonly y: Uint8Array;
  readonly u: Uint8Array;
  readonly v: Uint8Array;
}

/** Media capture devices and video output view. */
export interface CallMedia {
  /** Ask for the microphone, and the camera with `video`. False if there's no microphone. */
  permit(video: boolean): Promise<boolean>;
  /** Start the microphone and speaker. `audio` gets 20 ms of 48 kHz mono at a time. */
  startAudio(audio: (pcm: Int16Array) => void): void;
  stopAudio(): void;
  setMicrophone(on: boolean): void;
  play(pcm: Int16Array, channels: number, rate: number): void;
  /** Start a camera and feed frames to local video. Return false if no camera exists. */
  startCamera(front: boolean, video: (frame: Frame) => void): boolean;
  stopCamera(): void;
  /** Render a remote video frame or pass null to hide. */
  show(frame: Frame | null): void;
  /** Keep the microphone running during a call, and the camera for video calls. */
  inCall(on: boolean, video: boolean): void;
}

export type CallPhase =
  /** They call us. */
  | "ringing"
  /** We call them. */
  | "calling"
  /** The home is connecting an answered call for a linked profile. */
  | "connecting"
  | "active"
  /** The call is on another device of the account. */
  | "elsewhere";

/** The call on screen. Every change makes a new object. */
export interface CallState {
  /** The public key of the friend in hex. */
  readonly key: string;
  readonly incoming: boolean;
  readonly video: boolean;
  readonly phase: CallPhase;
  /** When it became active, in ms since the epoch. */
  readonly since: number;
  readonly microphone: boolean;
  readonly camera: boolean;
  readonly front: boolean;
  /** Whether they send video. */
  readonly theirVideo: boolean;
}

/** Bit rates in kbit/s. */
export const AUDIO_BIT_RATE = 48;
export const VIDEO_BIT_RATE = 2500;

/** The sampling rate and channels of the microphone. */
const RATE = 48000;

/** Get the outcome of a call that ended. */
export function outcome(call: CallState, now: number): CallNote {
  if (call.phase === "active") {
    return {
      video: call.video,
      outcome: "answered",
      seconds: Math.round((now - call.since) / 1000),
    };
  }
  return {
    video: call.video,
    outcome: call.incoming && call.phase === "ringing" ? "declined" : "missed",
    seconds: 0,
  };
}

/**
 * ToxAV calls, one at a time. The media goes to `peer`: the friend on a local
 * profile, or the home on a linked profile.
 */
export class AVCalls {
  readonly state = new Observable<CallState | null>(null);
  readonly #av: ToxAV;
  readonly #media: CallMedia;
  readonly #friend: (key: string) => Friend | undefined;
  /** Report the final outcome when a call ends. */
  readonly #ended: (key: string, incoming: boolean, note: CallNote) => void;
  /** Called when a friend calls. Return false to refuse. */
  readonly #ringing: (key: string, video: boolean) => boolean;
  #peer: Friend | undefined;
  #disposed = false;

  constructor(
    tox: Tox,
    media: CallMedia,
    friend: (key: string) => Friend | undefined,
    ringing: (key: string, video: boolean) => boolean,
    ended: (key: string, incoming: boolean, note: CallNote) => void
  ) {
    this.#av = new ToxAV(tox);
    this.#media = media;
    this.#friend = friend;
    this.#ringing = ringing;
    this.#ended = ended;
    void this.#run();
  }

  get call(): CallState | null {
    return this.state.snapshot();
  }

  /** Call the friend `key` through `peer`. */
  async place(key: string, peer: Friend, video: boolean): Promise<void> {
    if (this.call !== null || !(await this.#media.permit(video))) {
      return;
    }
    try {
      this.#av.call(peer, AUDIO_BIT_RATE, video ? VIDEO_BIT_RATE : 0);
    } catch (e) {
      // They went offline, or are in a call with us already.
      if (e instanceof CallError) {
        return;
      }
      throw e;
    }
    this.#peer = peer;
    this.#set(this.#fresh(key, false, video, "calling"));
    this.#media.inCall(true, video);
  }

  /** Answer the call that rings, through `peer`. */
  async answer(peer: Friend, video: boolean): Promise<boolean> {
    const call = this.call;
    if (call === null || !(await this.#media.permit(video))) {
      return false;
    }
    try {
      this.#av.answer(peer, AUDIO_BIT_RATE, video ? VIDEO_BIT_RATE : 0);
    } catch (e) {
      // They hung up meanwhile.
      if (e instanceof AnswerError) {
        return false;
      }
      throw e;
    }
    this.#peer = peer;
    this.#activate({ ...call, video, camera: video });
    return true;
  }

  /**
   * Wait for the home to connect us to the call with `key`. The UI shows it as
   * connecting, or calling if we started the call.
   */
  async expect(key: string, incoming: boolean, video: boolean): Promise<boolean> {
    if (!(await this.#media.permit(video))) {
      return false;
    }
    const phase = incoming ? "connecting" : "calling";
    this.#set({
      ...(this.call ?? this.#fresh(key, incoming, video, phase)),
      phase,
      video,
      camera: video,
    });
    this.#media.inCall(true, video);
    return true;
  }

  /** Show a call that rings or goes on elsewhere, which we have no ToxAV call for. */
  show(call: CallState | null): void {
    if (this.#peer === undefined) {
      this.#set(call);
    }
  }

  hangUp(): void {
    const call = this.call;
    if (call === null) {
      return;
    }
    const peer = this.#peer ?? this.#friend(call.key);
    if (peer !== undefined) {
      this.#control(peer, "CANCEL");
    }
    this.#end();
  }

  setMicrophone(on: boolean): void {
    const call = this.call;
    if (call !== null) {
      this.#media.setMicrophone(on);
      this.#set({ ...call, microphone: on });
    }
  }

  async setCamera(on: boolean): Promise<void> {
    // Audio calls start without the camera permission.
    if (on && !(await this.#media.permit(true))) {
      return;
    }
    const call = this.call;
    if (call === null || this.#peer === undefined) {
      return;
    }
    if (on) {
      try {
        this.#av.videoSetBitRate(this.#peer, VIDEO_BIT_RATE);
      } catch (e) {
        // The call ended meanwhile.
        if (!(e instanceof BitRateSetError)) {
          throw e;
        }
      }
      if (!this.#startCamera(call.front)) {
        return;
      }
    } else {
      this.#media.stopCamera();
    }
    this.#control(this.#peer, on ? "SHOW_VIDEO" : "HIDE_VIDEO");
    this.#media.inCall(true, on);
    this.#set({ ...call, camera: on });
  }

  switchCamera(): void {
    const call = this.call;
    if (call?.camera === true && this.#startCamera(!call.front)) {
      this.#set({ ...call, front: !call.front });
    }
  }

  [Symbol.dispose](): void {
    if (this.call !== null) {
      this.#end();
    }
    this.#disposed = true;
  }

  async #run(): Promise<void> {
    for await (const event of this.#av.events()) {
      if (this.#disposed) {
        return;
      }
      this.#handle(event);
    }
  }

  #handle(event: ToxAVEvent): void {
    const call = this.call;
    switch (event.type) {
      case "CALL": {
        if (call !== null && this.#peer === undefined && call.phase !== "ringing") {
          void this.answer(event.friend, call.video);
          return;
        }
        const key = toKey(event.friend);
        if (call !== null || !this.#ringing(key, event.videoEnabled)) {
          this.#control(event.friend, "CANCEL");
          if (call === null || call.key !== key) {
            this.#ended(key, true, { video: event.videoEnabled, outcome: "missed", seconds: 0 });
          }
          return;
        }
        this.#peer = event.friend;
        this.#set(this.#fresh(key, true, event.videoEnabled, "ringing"));
        this.#media.inCall(true, false);
        break;
      }
      case "CALL_STATE": {
        if (call === null || event.friend.number !== this.#peer?.number) {
          return;
        }
        if (event.state.has("FINISHED") || event.state.has("ERROR")) {
          this.#end();
          return;
        }
        const theirVideo = event.state.has("SENDING_V");
        if (call.phase === "calling") {
          this.#activate({ ...call, theirVideo });
        } else {
          this.#set({ ...call, theirVideo });
        }
        if (!theirVideo) {
          this.#media.show(null);
        }
        break;
      }
      case "AUDIO_RECEIVE_FRAME":
        if (call?.phase === "active") {
          this.#media.play(event.pcm, event.channels, event.samplingRate);
        }
        break;
      case "VIDEO_RECEIVE_FRAME":
        if (call?.phase === "active") {
          this.#media.show(event);
        }
        break;
      case "AUDIO_BIT_RATE":
      case "VIDEO_BIT_RATE":
        break;
    }
  }

  #fresh(key: string, incoming: boolean, video: boolean, phase: CallPhase): CallState {
    return {
      key,
      incoming,
      video,
      phase,
      since: 0,
      microphone: true,
      camera: video,
      front: true,
      theirVideo: false,
    };
  }

  #activate(call: CallState): void {
    this.#set({ ...call, phase: "active", since: Date.now() });
    this.#media.startAudio((pcm) => {
      const peer = this.#peer;
      if (peer !== undefined && this.call?.phase === "active") {
        this.#send(() => this.#av.audioSendFrame(peer, pcm, 1, RATE));
      }
    });
    this.#media.setMicrophone(call.microphone);
    if (call.camera) {
      this.#startCamera(call.front);
    }
    this.#media.inCall(true, call.camera);
  }

  #startCamera(front: boolean): boolean {
    return this.#media.startCamera(front, (frame) => {
      const peer = this.#peer;
      if (peer !== undefined && this.call?.phase === "active" && this.call.camera) {
        this.#send(() =>
          this.#av.videoSendFrame(peer, frame.width, frame.height, frame.y, frame.u, frame.v)
        );
      }
    });
  }

  #end(): void {
    const call = this.call;
    this.#media.stopCamera();
    this.#media.stopAudio();
    this.#media.show(null);
    this.#media.inCall(false, false);
    this.#peer = undefined;
    this.#set(null);
    if (call !== null && call.phase !== "elsewhere") {
      this.#ended(call.key, call.incoming, outcome(call, Date.now()));
    }
  }

  #send(send: () => void): void {
    try {
      send();
    } catch (e) {
      // Frames that come as the call ends have nowhere to go.
      if (!(e instanceof SendFrameError)) {
        throw e;
      }
    }
  }

  #control(peer: Friend, control: "CANCEL" | "SHOW_VIDEO" | "HIDE_VIDEO"): void {
    try {
      this.#av.callControl(peer, control);
    } catch (e) {
      if (!(e instanceof CallControlError)) {
        throw e;
      }
    }
  }

  #set(call: CallState | null): void {
    this.state.set(call);
  }
}

function toKey(friend: Friend): string {
  return Array.from(friend.publicKey, (b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}
