import {
  FileControlError,
  FileKind,
  FileSendChunkError,
  FileSendError,
  type File,
  type Friend,
} from "js-toxcore-c";

import { fromHex, toHex } from "./hex.ts";
import type { FileInfo, Message, Store } from "./store.ts";

/** Reads and writes files on the device. Handles are numbers. */
export interface Files {
  /** Open a picked file or a path for reading. */
  openRead(uri: string): number;
  /** Make a file at a path, or open it to continue it. */
  openWrite(path: string): number;
  read(handle: number, position: number, length: number): Uint8Array;
  write(handle: number, position: number, data: Uint8Array): void;
  close(handle: number): void;
  /** The size of a file at a path, or -1 if there's none. */
  sizeOf(path: string): number;
  remove(path: string): void;
  /** Move a file, replacing any file at `to`. */
  rename(from: string, to: string): void;
}

/** A file to send: a picked file or a path. */
export interface Source {
  readonly uri: string;
  readonly name: string;
  readonly size: number;
}

/** Show file progress at most every 250 ms. */
const PROGRESS_MS = 250;

/** Characters that can't be in a file name on the phone. */
const UNSAFE = /[/\\:*?"<>|\0]/g;

/** A transfer that toxcore runs now. */
interface Running {
  readonly index: number;
  readonly file: File;
  /** Undefined until the file is opened. */
  handle: number | undefined;
  info: FileInfo;
}

/**
 * File transfers with one friend. Each file is a message in the chat. When the
 * connection drops, the transfer is paused. It continues when the sender
 * offers the file again with the same file ID.
 */
export class Transfers {
  readonly #key: string;
  readonly #store: Store;
  readonly #files: Files;
  /** The directory for received files. */
  readonly #dir: string;
  /** Called when a file message changes. */
  readonly #changed: (message: Message) => void;
  /** Map of active transfers by toxcore file number. */
  readonly #incoming = new Map<number, Running>();
  readonly #outgoing = new Map<number, Running>();
  #showing: ReturnType<typeof setTimeout> | undefined;
  readonly #unshown = new Set<Running>();

  constructor(
    key: string,
    store: Store,
    files: Files,
    dir: string,
    changed: (message: Message) => void
  ) {
    this.#key = key;
    this.#store = store;
    this.#files = files;
    this.#dir = dir;
    this.#changed = changed;
  }

  /** Offer files to the friend, if online. Otherwise they wait. */
  send(friend: Friend | undefined, source: Source): Message {
    const message = this.#store.add(this.#key, {
      time: Date.now(),
      outgoing: true,
      action: false,
      text: source.name,
      delivered: false,
      file: { size: source.size, state: "paused", done: 0, path: source.uri },
    });
    this.#store.setFiles(this.#key, [...this.#store.files(this.#key), message.index]);
    if (friend !== undefined) {
      this.#offer(friend, message.index);
    }
    return this.#store.message(this.#key, message.index) ?? message;
  }

  /**
   * Take a file the friend offers. A file we have part of goes on. Return the
   * new message for a new file.
   */
  offered(file: File, size: number, name: string, accept: boolean): Message | undefined {
    const id = toHex(file.id);
    for (const index of this.#store.files(this.#key)) {
      const message = this.#store.message(this.#key, index);
      const info = message?.file;
      if (message === undefined || message.outgoing || info?.id !== id) {
        continue;
      }
      const running: Running = { index, file, handle: undefined, info };
      this.#incoming.set(file.number, running);
      if (info.state === "offered") {
        // This earlier offer is still awaiting user confirmation.
        if (accept) {
          this.#start(running, 0);
        }
      } else {
        this.#start(running, info.done);
      }
      return undefined;
    }
    const message = this.#store.add(this.#key, {
      time: Date.now(),
      outgoing: false,
      action: false,
      text: name,
      delivered: true,
      file: { size, state: "offered", done: 0, id },
    });
    this.#store.setFiles(this.#key, [...this.#store.files(this.#key), message.index]);
    const running: Running = { index: message.index, file, handle: undefined, info: message.file! };
    this.#incoming.set(file.number, running);
    if (accept) {
      this.#start(running, 0);
    }
    return this.#store.message(this.#key, message.index) ?? message;
  }

  /** Accept or decline an offered file. */
  answer(index: number, accept: boolean): void {
    const running = this.#find(this.#incoming, index);
    if (running === undefined) {
      // The friend is offline. The friend offers the file again when back.
      const info = this.#store.message(this.#key, index)?.file;
      if (info?.state === "offered") {
        this.#set(index, { ...info, state: accept ? "paused" : "stopped" });
        if (!accept) {
          this.#forget(index);
        }
      }
      return;
    }
    if (running.info.state !== "offered") {
      return;
    }
    if (accept) {
      this.#start(running, 0);
    } else {
      this.#control(running, "CANCEL");
      this.#end(this.#incoming, running, "stopped");
    }
  }

  /** Stop a file either way. */
  cancel(index: number): void {
    for (const transfers of [this.#incoming, this.#outgoing]) {
      const running = this.#find(transfers, index);
      if (running !== undefined) {
        this.#control(running, "CANCEL");
        this.#end(transfers, running, "stopped");
        return;
      }
    }
    // A paused file has no transfer in toxcore.
    const message = this.#store.message(this.#key, index);
    if (message?.file !== undefined && message.file.state === "paused") {
      this.#set(index, { ...message.file, state: "stopped" });
      this.#forget(index);
    }
  }

  chunk(file: File, position: number, data: Uint8Array): void {
    const running = this.#incoming.get(file.number);
    if (running === undefined || running.handle === undefined) {
      return;
    }
    if (data.length === 0) {
      this.#end(this.#incoming, running, "done");
      return;
    }
    this.#files.write(running.handle, position, data);
    this.#progress(running, position + data.length);
  }

  chunkRequest(file: File, position: number, length: number): void {
    const running = this.#outgoing.get(file.number);
    if (running === undefined) {
      return;
    }
    if (length === 0) {
      this.#end(this.#outgoing, running, "done");
      return;
    }
    let data: Uint8Array;
    try {
      running.handle ??= this.#files.openRead(running.info.path!);
      data = this.#files.read(running.handle, position, length);
    } catch {
      // The file is gone, or we may no longer read it.
      this.#control(running, "CANCEL");
      this.#end(this.#outgoing, running, "stopped");
      return;
    }
    try {
      file.sendChunk(BigInt(position), data);
    } catch (e) {
      if (!(e instanceof FileSendChunkError)) {
        throw e;
      }
      return;
    }
    this.#progress(running, position + data.length);
  }

  control(file: File, control: "RESUME" | "PAUSE" | "CANCEL"): void {
    for (const transfers of [this.#incoming, this.#outgoing]) {
      const running = transfers.get(file.number);
      if (running === undefined || running.file.serial !== file.serial) {
        continue;
      }
      if (control === "CANCEL") {
        this.#end(transfers, running, "stopped");
      } else if (control === "RESUME" && running.info.state === "paused") {
        this.#show(running, { ...running.info, state: "going" });
      }
    }
  }

  /** Pause all transfers after a disconnect. */
  offline(): void {
    clearTimeout(this.#showing);
    this.#showing = undefined;
    this.#unshown.clear();
    for (const transfers of [this.#incoming, this.#outgoing]) {
      for (const running of transfers.values()) {
        if (running.handle !== undefined) {
          this.#files.close(running.handle);
        }
        // Keep the offer. The friend offers the file again when back.
        if (running.info.state !== "offered") {
          this.#set(running.index, { ...running.info, state: "paused" });
        }
      }
      transfers.clear();
    }
  }

  /** Pause the files that were going when the app stopped. */
  restarted(): void {
    for (const index of this.#store.files(this.#key)) {
      const info = this.#store.message(this.#key, index)?.file;
      if (info?.state === "going") {
        this.#store.setFile(this.#key, index, { ...info, state: "paused" });
      }
    }
  }

  /** Offer unfinished outgoing files again. */
  online(friend: Friend): void {
    for (const index of this.#store.files(this.#key)) {
      const message = this.#store.message(this.#key, index);
      if (message?.outgoing === true && message.file?.state === "paused") {
        this.#offer(friend, index);
      }
    }
  }

  #offer(friend: Friend, index: number): void {
    const message = this.#store.message(this.#key, index);
    const info = message?.file;
    if (message === undefined || info === undefined) {
      return;
    }
    let file: File;
    try {
      file = friend.fileSend(
        FileKind.DATA,
        BigInt(info.size),
        message.text,
        info.id === undefined ? undefined : fromHex(info.id)
      );
    } catch (e) {
      if (e instanceof FileSendError) {
        // The friend went offline, or toxcore has too many transfers. We
        // offer the file again on the next connection.
        return;
      }
      throw e;
    }
    const sent = { ...info, id: toHex(file.id) };
    this.#set(index, sent);
    this.#outgoing.set(file.number, { index, file, handle: undefined, info: sent });
  }

  #start(running: Running, from: number): void {
    const path = running.info.path ?? this.#pathFor(running.index);
    try {
      if (from > 0) {
        running.file.seek(BigInt(from));
      }
      running.file.control("RESUME");
    } catch (e) {
      if (e instanceof FileControlError) {
        return;
      }
      throw e;
    }
    running.handle = this.#files.openWrite(path);
    running.info = { ...running.info, state: "going", path, done: from };
    this.#set(running.index, running.info);
  }

  #pathFor(index: number): string {
    const message = this.#store.message(this.#key, index);
    const name = (message?.text ?? "").replace(UNSAFE, "_") || "file";
    return `${this.#dir}/${index}-${name}`;
  }

  #progress(running: Running, done: number): void {
    running.info = { ...running.info, done: Math.max(running.info.done, done) };
    this.#unshown.add(running);
    this.#showing ??= setTimeout(() => {
      this.#showing = undefined;
      for (const r of this.#unshown) {
        this.#show(r, r.info);
      }
      this.#unshown.clear();
    }, PROGRESS_MS);
  }

  #show(running: Running, info: FileInfo): void {
    running.info = info;
    const message = this.#store.setFile(this.#key, running.index, info);
    if (message !== undefined) {
      this.#changed(message);
    }
  }

  #end(transfers: Map<number, Running>, running: Running, state: "done" | "stopped"): void {
    transfers.delete(running.file.number);
    this.#unshown.delete(running);
    if (running.handle !== undefined) {
      this.#files.close(running.handle);
    }
    const done = state === "done" ? running.info.size : running.info.done;
    this.#set(running.index, { ...running.info, state, done });
    this.#forget(running.index);
  }

  #forget(index: number): void {
    this.#store.setFiles(
      this.#key,
      this.#store.files(this.#key).filter((i) => i !== index)
    );
  }

  #set(index: number, info: FileInfo): void {
    const message = this.#store.setFile(this.#key, index, info);
    if (message !== undefined) {
      this.#changed(message);
    }
  }

  #find(transfers: Map<number, Running>, index: number): Running | undefined {
    for (const running of transfers.values()) {
      if (running.index === index) {
        return running;
      }
    }
    return undefined;
  }

  #control(running: Running, control: "RESUME" | "CANCEL"): void {
    try {
      running.file.control(control);
    } catch (e) {
      if (!(e instanceof FileControlError)) {
        throw e;
      }
    }
  }
}
