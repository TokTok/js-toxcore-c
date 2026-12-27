import { sleep } from "./sleep.ts";

/**
 * A Tox or ToxAV instance. `using` disposes of it at the end of the scope.
 * Calling `[Symbol.dispose]()` does the same. After that, everything but
 * disposing again throws an error with the code `ERR_USE_AFTER_CLOSE`.
 */
export abstract class Instance<Event> implements Disposable {
  /** This is false after disposing. */
  abstract get exists(): boolean;

  /** The time to wait before the next `iterate()`, in milliseconds. */
  abstract get iterationInterval(): number;

  /** Do all network work and return the events since the last time. */
  abstract iterate(): Event[];

  /** Iterate every `iterationInterval` and yield all events. This ends after disposing. */
  async *events(): AsyncGenerator<Event, void, undefined> {
    while (this.exists) {
      for (const event of this.iterate()) {
        yield event;
        if (!this.exists) {
          return;
        }
      }
      await sleep(this.iterationInterval);
    }
  }

  abstract [Symbol.dispose](): void;
}
