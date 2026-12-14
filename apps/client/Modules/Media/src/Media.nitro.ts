import { Android, type HybridObject } from "nitro-core";

export * from "#nitro/Media";

/** A planar YUV 4:2:0 frame with no padding between rows. */
export interface VideoFrame {
  width: number;
  height: number;
  y: ArrayBuffer;
  /** `((width + 1) / 2) * ((height + 1) / 2)` bytes, as are `v`'s. */
  u: ArrayBuffer;
  v: ArrayBuffer;
}

/** The microphone, speaker and camera of calls. */
@Android({ language: "kotlin", implementation: { className: "HybridMedia" } })
export declare class Media extends HybridObject {
  public constructor();
  /** Called with 20 ms frames of 48 kHz mono 16-bit microphone audio. */
  onAudio?: (pcm: ArrayBuffer) => void;
  /** Called with upright camera frames, 15 a second at most. */
  onVideo?: (frame: VideoFrame) => void;
  /** Ask for the microphone, and the camera with `video`. False if there's no microphone. */
  requestPermissions(video: boolean): Promise<boolean>;
  /** Start the microphone and speaker for a call. */
  startAudio(): void;
  stopAudio(): void;
  /** Mute or unmute the microphone. */
  setMicrophone(on: boolean): void;
  /** Play 16-bit samples, the channels taking turns. */
  play(pcm: ArrayBuffer, channels: number, rate: number): void;
  /** Start the front or back camera. False if there's none or it may not. */
  startCamera(front: boolean): boolean;
  stopCamera(): void;
  /** The available call audio outputs: earpiece, speaker, wired or bluetooth. */
  readonly outputs: string[];
  output: string;
  /** Convert a frame to RGBA pixels, for showing. */
  toRgba(frame: VideoFrame): ArrayBuffer;
}
