import { setTimeout } from "node:timers/promises";

import { Tox, type Friend, type ToxEvent } from "../src/index.ts";

export const options = { localDiscoveryEnabled: false, ipv6Enabled: false };

/** Iterate the Toxes and pass each event to `handle` until it returns true. */
export async function run(
  toxes: Tox[],
  handle: (tox: Tox, event: ToxEvent) => boolean | void
): Promise<void> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    for (const tox of toxes) {
      for (const event of tox.iterate()) {
        if (handle(tox, event) === true) {
          return;
        }
      }
    }
    await setTimeout(Math.min(...toxes.map((t) => t.iterationInterval)));
  }
  throw new Error("timed out");
}

/**
 * Make two Toxes friends and wait until both are connected. Returns the
 * handles: Bob as a friend of Alice, then Alice as a friend of Bob. The
 * `others` keep running meanwhile, so their connections stay up.
 */
export async function befriend(
  alice: Tox,
  bob: Tox,
  others: Tox[] = []
): Promise<[Friend, Friend]> {
  bob.bootstrap("127.0.0.1", alice.udpPort, alice.dhtId);
  const friends: [Friend, Friend] = [
    alice.friendAddNorequest(bob.publicKey),
    bob.friendAddNorequest(alice.publicKey),
  ];
  const connected = new Set<Tox>();
  await run([alice, bob, ...others], (tox, event) => {
    if (
      (tox === alice || tox === bob) &&
      event.type === "FRIEND_CONNECTION_STATUS" &&
      event.connectionStatus !== "NONE"
    ) {
      connected.add(tox);
    }
    return connected.size === 2;
  });
  return friends;
}
