import { Android, type HybridObject } from "nitro-core";

export * from "#nitro/Background";

/** The foreground service and notifications. */
@Android({ language: "kotlin", implementation: { className: "HybridBackground" } })
export declare class Background extends HybridObject {
  public constructor();
  /** Whether a foreground service keeps the app running while it's closed. */
  stayConnected: boolean;
  /** Whether the app is on screen. */
  readonly visible: boolean;
  /** The device name from the settings, or the model if there's none. */
  readonly deviceName: string;
  /** Called when the app comes on screen or leaves it. */
  onVisibleChanged?: (visible: boolean) => void;
  /** Callback receiving the tag when the user taps a notification. */
  onOpen?: (tag: string) => void;
  /** Show a notification that opens the app. The same tag replaces it. */
  notify(tag: string, title: string, text: string): void;
  cancel(tag: string): void;
  /** Called when the user answers or declines a call in the notification. */
  onCall?: (tag: string, answer: boolean) => void;
  /** Ring over the lock screen. The same tag replaces it. Cancel the tag to stop it. */
  ring(tag: string, title: string, video: boolean): void;
  /** Keep the microphone running during a call, and the camera for video calls. */
  inCall(on: boolean, video: boolean): void;
  /** Ask Android for the notification permission if it needs one. */
  requestPermission(): void;
}
