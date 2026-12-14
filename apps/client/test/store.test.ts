import assert from "node:assert/strict";
import { test } from "node:test";

import { Store } from "../src/store.ts";
import { MemoryStorage } from "./util.ts";

test("a linked profile forgets events from before options were arrays, keeping the link", () => {
  const storage = new MemoryStorage();
  const link = { home: "AA".repeat(38), code: null, since: 1 };
  storage.set("link", JSON.stringify(link));
  storage.set("event.01", Uint8Array.of(1).buffer);
  storage.set("profile", Uint8Array.of(2).buffer);

  const store = new Store(storage);
  assert.deepEqual(store.events(), []);
  assert.deepEqual(store.link, link);
  assert.deepEqual(store.profile, Uint8Array.of(2));

  // Events from now on stay.
  store.addEvent("02", Uint8Array.of(3));
  assert.deepEqual(new Store(storage).events(), [Uint8Array.of(3)]);
});
