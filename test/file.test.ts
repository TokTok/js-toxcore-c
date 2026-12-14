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
  const sent = bobOfAlice.fileSend(FileKind.DATA, BigInt(content.length), "hello.txt");
  const chunks: Uint8Array[] = [];
  await run([alice, bob], (tox, event) => {
    switch (event.type) {
      case "FILE_RECV":
        assert.deepEqual(event.file.id, sent.id);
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

  const sent = bobOfAlice.fileSend(FileKind.DATA, 1000n, "cancelled.txt");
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
  assert.equal(cancelled.serial, sent.serial);
  assert.equal(cancelled.exists, false);
  assert.throws(
    () => cancelled?.control("RESUME"),
    (err) => err instanceof FileControlError && err.code === "NOT_FOUND"
  );
});

test("a file sent again with the same id is another file", async () => {
  using alice = new Tox(options);
  using bob = new Tox(options);
  const [bobOfAlice] = await befriend(alice, bob);

  // Avatars use the hash as the file id.
  const hash = new Uint8Array(32).fill(7);
  bobOfAlice.fileSend(FileKind.AVATAR, 1000n, "avatar.png", hash);
  let first: File | undefined;
  await run([alice, bob], (tox, event) => {
    if (tox === bob && event.type === "FILE_RECV" && first === undefined) {
      first = event.file;
      event.file.control("CANCEL");
    } else if (tox === alice && event.type === "FILE_RECV_CONTROL") {
      bobOfAlice.fileSend(FileKind.AVATAR, 1000n, "avatar.png", hash);
    } else if (tox === bob && event.type === "FILE_RECV") {
      assert.ok(first);
      assert.equal(event.file.number, first.number);
      assert.deepEqual(event.file.id, hash);
      assert.equal(first.exists, false);
      assert.throws(
        () => first?.control("RESUME"),
        (err) => err instanceof FileControlError && err.code === "NOT_FOUND"
      );
      assert.notEqual(event.file.serial, first.serial);
      return true;
    }
  });
});
