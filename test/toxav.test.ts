import assert from "node:assert/strict";
import { setTimeout } from "node:timers/promises";
import { test } from "node:test";

import { Tox, type Friend } from "../src/index.ts";
import {
  AvCallControlError,
  AvCallError,
  AvNewError,
  AvSendFrameError,
  ToxAV,
  type ToxAVEvent,
} from "../src/toxav.ts";
import { befriend, options } from "./util.ts";

/**
 * Iterate the Toxes and their AVs, passing each AV event to `handle` until it
 * returns true. `each` runs before every round.
 */
async function runAV(
  pairs: [Tox, ToxAV][],
  handle: (av: ToxAV, event: ToxAVEvent) => boolean | void,
  each: () => void = () => {}
): Promise<void> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    each();
    for (const [tox, av] of pairs) {
      tox.iterate();
      for (const event of av.iterate()) {
        if (handle(av, event) === true) {
          return;
        }
      }
    }
    await setTimeout(
      Math.min(...pairs.map(([tox, av]) => Math.min(tox.iterationInterval, av.iterationInterval)))
    );
  }
  throw new Error("timed out");
}

/** Start an audio and video call from Alice to Bob, and wait until Alice sees Bob answer. */
async function startCall(alice: [Tox, ToxAV], bob: [Tox, ToxAV], toBob: Friend): Promise<void> {
  alice[1].call(toBob, 48, 5000);
  await runAV([alice, bob], (av, event) => {
    if (av === bob[1] && event.type === "CALL") {
      assert.equal(event.audioEnabled, true);
      assert.equal(event.videoEnabled, true);
      assert.deepEqual(event.friend.publicKey, alice[0].publicKey);
      av.answer(event.friend, 48, 5000);
    }
    return av === alice[1] && event.type === "CALL_STATE" && event.state.has("ACCEPTING_A");
  });
}

test("a call rings the friend, and frames reach them once they answer", async () => {
  using alice = new Tox(options);
  using bob = new Tox(options);
  using aliceAV = new ToxAV(alice);
  using bobAV = new ToxAV(bob);
  const [toBob] = await befriend(alice, bob);
  await startCall([alice, aliceAV], [bob, bobAV], toBob);

  const pcm = new Int16Array(960 * 2);
  const [width, height] = [64, 48];
  const y = new Uint8Array(width * height);
  const chroma = new Uint8Array((width / 2) * (height / 2));
  let audio = false;
  let video = false;
  await runAV(
    [
      [alice, aliceAV],
      [bob, bobAV],
    ],
    (av, event) => {
      if (av === bobAV && event.type === "AUDIO_RECEIVE_FRAME") {
        assert.equal(event.channels, 2);
        assert.equal(event.samplingRate, 48000);
        assert.equal(event.pcm.length % event.channels, 0);
        audio = true;
      }
      if (av === bobAV && event.type === "VIDEO_RECEIVE_FRAME") {
        assert.equal(event.width, width);
        assert.equal(event.height, height);
        assert.equal(event.y.length, width * height);
        assert.equal(event.u.length, chroma.length);
        assert.equal(event.v.length, chroma.length);
        video = true;
      }
      return audio && video;
    },
    () => {
      aliceAV.audioSendFrame(toBob, pcm, 2, 48000);
      aliceAV.videoSendFrame(toBob, width, height, y, chroma, chroma);
    }
  );

  aliceAV.callControl(toBob, "CANCEL");
  const iterate = setInterval(() => {
    alice.iterate();
    aliceAV.iterate();
    bob.iterate();
  }, 20);
  try {
    // Disposing while handling an event ends events().
    for await (const event of bobAV.events()) {
      if (event.type === "CALL_STATE" && event.state.has("FINISHED")) {
        bobAV[Symbol.dispose]();
      }
    }
  } finally {
    clearInterval(iterate);
  }
});

test("calls to a friend of another Tox fail like a missing friend", () => {
  using alice = new Tox(options);
  using bob = new Tox(options);
  using aliceAV = new ToxAV(alice);
  alice.friendAddNorequest(bob.publicKey);
  const ofBob = bob.friendAddNorequest(alice.publicKey);
  const call = () => aliceAV.call(ofBob, 48, 0);
  const notFound = (err: unknown) => err instanceof AvCallError && err.code === "FRIEND_NOT_FOUND";
  assert.throws(call, notFound);
  // It's only readonly in TypeScript.
  Object.assign(aliceAV, { tox: bob });
  assert.throws(call, notFound);
});

test("controlling a call that isn't there throws", () => {
  using alice = new Tox(options);
  using bob = new Tox(options);
  using aliceAV = new ToxAV(alice);
  const toBob = alice.friendAddNorequest(bob.publicKey);
  assert.throws(
    () => aliceAV.callControl(toBob, "PAUSE"),
    (err) => err instanceof AvCallControlError && err.code === "FRIEND_NOT_IN_CALL"
  );
  assert.throws(() => aliceAV.callControl(toBob, "HANG_UP" as never), RangeError);
});

test("frames of the wrong size throw instead of crashing", () => {
  using alice = new Tox(options);
  using bob = new Tox(options);
  using aliceAV = new ToxAV(alice);
  const toBob = alice.friendAddNorequest(bob.publicKey);
  const plane = new Uint8Array(4);
  assert.throws(() => aliceAV.videoSendFrame(toBob, 64, 48, plane, plane, plane), RangeError);
  assert.throws(() => aliceAV.audioSendFrame(toBob, new Int16Array(3), 2, 48000), RangeError);
  assert.throws(() => aliceAV.audioSendFrame(toBob, new Int16Array(960), 0, 48000), RangeError);
  assert.throws(
    () => aliceAV.audioSendFrame(toBob, new Int16Array(0), 2, 48000),
    (err) => err instanceof AvSendFrameError && err.code === "FRIEND_NOT_IN_CALL"
  );
});

test("a Tox has at most one ToxAV", () => {
  using tox = new Tox(options);
  using av = new ToxAV(tox);
  assert.throws(
    () => new ToxAV(tox),
    (err) => err instanceof AvNewError && err.code === "MULTIPLE"
  );
  av[Symbol.dispose]();
  using again = new ToxAV(tox);
  assert.equal(typeof again.iterationInterval, "number");
});

test("disposing the Tox first disposes its ToxAV", async () => {
  const tox = new Tox(options);
  const av = new ToxAV(tox);
  const events = av.events();
  tox[Symbol.dispose]();
  assert.throws(() => av.iterate(), { code: "ERR_USE_AFTER_CLOSE" });
  assert.deepEqual(await events.next(), { done: true, value: undefined });
  av[Symbol.dispose]();
});
