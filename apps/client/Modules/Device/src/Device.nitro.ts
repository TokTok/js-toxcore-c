import { Android, type HybridObject } from "nitro-core";

export * from "#nitro/Device";

/** File selected by the user or shared from another app. */
export interface PickedFile {
  uri: string;
  name: string;
  size: number;
  /** MIME type or "" if unknown. */
  type: string;
}

export interface Shared {
  text: string;
  files: PickedFile[];
}

/** A place on Earth, in degrees. */
export interface Place {
  latitude: number;
  longitude: number;
}

/** Clipboard, links, files, camera and location for the chats. */
@Android({ language: "kotlin", implementation: { className: "HybridDevice" } })
export declare class Device extends HybridObject {
  public constructor();
  readonly filesDir: string;
  /** Called when another app shares text or files. */
  onShared?: (shared: Shared) => void;
  /** Put text on the clipboard. */
  copy(text: string): void;
  /** Open a link in the app for it. Returns false if there's none. */
  open(url: string): boolean;
  /** Share text with another app. */
  share(text: string): void;
  /** Let the user pick files. Empty if they cancel. */
  pickFiles(): Promise<PickedFile[]>;
  /** Take a picture with the camera into a file at `path`. False if the user cancels. */
  takePicture(path: string): Promise<boolean>;
  /** Find where the phone is. Undefined if it can't tell or may not. */
  findPlace(): Promise<Place | undefined>;
  /** Open a picked file or a path for reading. */
  openRead(uri: string): number;
  /** Open a path for writing, creating the file if needed. */
  openWrite(path: string): number;
  /** Read up to `length` bytes at `position`. */
  read(handle: number, position: number, length: number): ArrayBuffer;
  write(handle: number, position: number, data: ArrayBuffer): void;
  close(handle: number): void;
  /** The size of a file at a path, or -1 if there's none. */
  sizeOf(path: string): number;
  remove(path: string): void;
  /** Move a file, replacing any file at `to`. */
  rename(from: string, to: string): void;
  /** Copy a file to the Downloads folder, and return the name it got there. */
  saveToDownloads(path: string, name: string): string;
  /** Open a file in another app. Returns false if there is no such app. */
  view(path: string, type: string): boolean;
}
