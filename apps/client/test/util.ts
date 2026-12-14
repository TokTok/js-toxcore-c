import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import type { CallMedia, Files, Platform } from "../src/session.ts";
import type { Storage } from "../src/store.ts";

/** In-memory storage for tests. */
export class MemoryStorage implements Storage {
  readonly #values = new Map<string, string | number | ArrayBuffer>();

  set(key: string, value: string | number | ArrayBuffer): void {
    this.#values.set(key, value instanceof ArrayBuffer ? value.slice(0) : value);
  }

  getString(key: string): string | undefined {
    const value = this.#values.get(key);
    return typeof value === "string" ? value : undefined;
  }

  getNumber(key: string): number | undefined {
    const value = this.#values.get(key);
    return typeof value === "number" ? value : undefined;
  }

  getBuffer(key: string): ArrayBuffer | undefined {
    const value = this.#values.get(key);
    return value instanceof ArrayBuffer ? value.slice(0) : undefined;
  }

  remove(key: string): boolean {
    return this.#values.delete(key);
  }

  getAllKeys(): string[] {
    return [...this.#values.keys()];
  }
}

/** Local files for tests. */
export const nodeFiles: Files = {
  openRead: (uri) => fs.openSync(uri, "r"),
  openWrite: (file) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    return fs.openSync(file, fs.existsSync(file) ? "r+" : "w+");
  },
  read: (handle, position, length) => {
    const buffer = new Uint8Array(length);
    return buffer.subarray(0, fs.readSync(handle, buffer, 0, length, position));
  },
  write: (handle, position, data) => {
    fs.writeSync(handle, data, 0, data.length, position);
  },
  close: (handle) => fs.closeSync(handle),
  sizeOf: (file) => (fs.existsSync(file) ? fs.statSync(file).size : -1),
  remove: (file) => fs.rmSync(file, { force: true }),
  rename: (from, to) => fs.renameSync(from, to),
};

/** A visible device that records notifications. Files go to a new directory. */
export class FakePlatform implements Platform {
  readonly visible = true;
  readonly deviceName = "Test";
  readonly notifications: string[] = [];
  readonly files = nodeFiles;
  readonly dir = fs.mkdtempSync(path.join(os.tmpdir(), "js-tox-"));

  readonly media: CallMedia = {
    permit: () => Promise.resolve(true),
    startAudio: () => {},
    stopAudio: () => {},
    setMicrophone: () => {},
    play: () => {},
    startCamera: () => true,
    stopCamera: () => {},
    show: () => {},
    inCall: () => {},
  };

  setStayConnected(): void {}

  ring(_tag: string, title: string): void {
    this.notifications.push(`📞 ${title}`);
  }

  notify(_tag: string, _title: string, text: string): void {
    this.notifications.push(text);
  }

  cancel(): void {}
}

/** Wait until the state passes the check. */
export async function until<T>(
  source: { subscribe: (listener: () => void) => () => void; snapshot: () => T },
  check: (state: T) => boolean
): Promise<T> {
  return new Promise((resolve, reject) => {
    const done = (state: T) => {
      clearTimeout(timer);
      unsubscribe();
      resolve(state);
    };
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error("timed out"));
    }, 60_000);
    const unsubscribe = source.subscribe(() => {
      const state = source.snapshot();
      if (check(state)) {
        done(state);
      }
    });
    if (check(source.snapshot())) {
      done(source.snapshot());
    }
  });
}
