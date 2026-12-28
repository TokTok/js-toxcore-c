import assert from "node:assert/strict";
import { test } from "node:test";

import { FileControlError, FileKind, Tox, type File } from "../src/index.ts";
import { befriend, options, run } from "./util.ts";

const text = new TextEncoder();

test("a file arrives in chunks", async () => {
  using alice = new Tox(options);
  using bob = new Tox(options);
  const [bobOfAlice] = await befriend(alice, bob);

  const content = text.encode("hello file transfer");
  const sent = bobOfAlice.fileSend(FileKind.DATA, BigInt(content.length), undefined, "hello.txt");
  const chunks: Uint8Array[] = [];
  await run([alice, bob], (tox, event) => {
    switch (event.type) {
      case "FILE_RECV":
        assert.deepEqual(event.file.fileId, sent.fileId);
        assert.deepEqual(event.filename, text.encode("hello.txt"));
        assert.equal(event.fileSize, BigInt(content.length));
        event.file.control("RESUME");
        break;
      case "FILE_CHUNK_REQUEST": {
        const start = Number(event.position);
        if (event.length > 0) {
          event.file.sendChunk(event.position, content.subarray(start, start + event.length));
        }
        break;
      }
      case "FILE_RECV_CHUNK":
        chunks.push(event.data);
        return event.data.length === 0;
    }
  });
  assert.deepEqual(Buffer.concat(chunks), Buffer.from(content));
});

test("a cancelled file's event still names the file", async () => {
  using alice = new Tox(options);
  using bob = new Tox(options);
  const [bobOfAlice] = await befriend(alice, bob);

  const sent = bobOfAlice.fileSend(FileKind.DATA, 1000n, undefined, "cancelled.txt");
  let cancelled: File | undefined;
  await run([alice, bob], (tox, event) => {
    if (event.type === "FILE_RECV") {
      event.file.control("CANCEL");
    } else if (event.type === "FILE_RECV_CONTROL" && event.control === "CANCEL") {
      cancelled = event.file;
      return true;
    }
  });
  assert.ok(cancelled);
  assert.deepEqual(cancelled.fileId, sent.fileId);
  assert.equal(cancelled.exists, false);
  assert.throws(
    () => cancelled?.control("RESUME"),
    (err) => err instanceof FileControlError && err.code === "NOT_FOUND"
  );
});

test("a cancelled file isn't mixed up with the next one", async () => {
  using alice = new Tox(options);
  using bob = new Tox(options);
  const [bobOfAlice] = await befriend(alice, bob);

  // Avatars use the hash as the file id.
  const hash = new Uint8Array(32).fill(7);
  const sent = bobOfAlice.fileSend(FileKind.DATA, 1000n, undefined, "first");
  let first: File | undefined;
  await run([alice, bob], (tox, event) => {
    if (tox === bob && event.type === "FILE_RECV") {
      first = event.file;
      return true;
    }
  });
  // Bob receives both events in the same iteration. The second transfer reuses the same file number.
  sent.control("CANCEL");
  const next = bobOfAlice.fileSend(FileKind.DATA, 1000n, hash, "second");
  assert.equal(next.number, sent.number);

  let cancelled: File | undefined;
  await run([alice, bob], (tox, event) => {
    if (tox === bob && event.type === "FILE_RECV_CONTROL") {
      cancelled = event.file;
    } else if (tox === bob && event.type === "FILE_RECV") {
      assert.deepEqual(cancelled?.fileId, first?.fileId);
      assert.equal(cancelled?.number, event.file.number);
      assert.equal(cancelled?.exists, false);
      assert.deepEqual(event.file.fileId, hash);
      return true;
    }
  });
});
