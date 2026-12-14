import { Tox, type Friend } from "js-toxcore-c";
import {
  accountGraph,
  decodeMessage,
  decodeEvent,
  encodeMessage,
  EventStore,
  Frame,
  HOME_HELLO,
  idOf,
  publicKey,
  Session,
  type Content,
  type Event,
  type EventId,
  type GraphId,
  type PublicKey,
  type SessionMessage,
} from "js-toxcore-c/sync";

import { toHex } from "../src/hex.ts";

/**
 * Test home for a single synced device. We mark outgoing friend messages sent
 * and delivered immediately.
 */
export class TestHome implements Disposable {
  readonly tox = new Tox({ localDiscoveryEnabled: false, ipv6Enabled: false });
  readonly key: PublicKey = publicKey(this.tox.publicKey);
  readonly graph: GraphId = accountGraph(this.key);
  readonly store = new EventStore();
  readonly code = "00112233445566778899aabbccddeeff";
  readonly fromDevice: Event[] = [];
  #device: Friend | undefined;
  #incoming = new Frame.Reassembler();
  #inSession = false;
  #stopped = false;

  constructor() {
    this.write(this.graph, {
      type: "fact",
      subject: { type: "account" },
      value: { type: "address", address: this.tox.address },
    });
    void this.#run();
  }

  /** The pairing link for the device. */
  get link(): string {
    return `tox:${toHex(this.tox.address)}?pair=${this.code}`;
  }

  /** Write an event, and send it to the device if it's in session. */
  write(graph: GraphId, content: Content): EventId {
    const [id, bytes] = this.store.create(graph, this.key, Date.now(), content);
    if (this.#inSession) {
      this.#send([{ type: "events", events: [bytes] }]);
    }
    return id;
  }

  [Symbol.dispose](): void {
    this.#stopped = true;
    this.tox[Symbol.dispose]();
  }

  async #run(): Promise<void> {
    for await (const event of this.tox.events()) {
      if (this.#stopped) {
        return;
      }
      switch (event.type) {
        case "FRIEND_REQUEST":
          if (new TextDecoder().decode(event.message) === `pair:${this.code}`) {
            this.#device = this.tox.friendAddNorequest(event.publicKey);
            this.write(this.graph, { type: "device", pk: publicKey(event.publicKey), name: "" });
          }
          break;
        case "FRIEND_CONNECTION_STATUS":
          this.#inSession = false;
          if (event.connectionStatus !== "NONE") {
            this.#send([HOME_HELLO, Session.summary(this.store)]);
          }
          break;
        case "FRIEND_LOSSLESS_PACKET": {
          const bytes = this.#incoming.push(event.data);
          const message = bytes === null ? null : decodeMessage(bytes);
          if (message !== null) {
            this.#received(message);
          }
          break;
        }
      }
    }
  }

  #received(message: SessionMessage): void {
    switch (message.type) {
      case "hello":
        this.#inSession = true;
        break;
      case "events":
        for (const bytes of message.events) {
          if (!this.store.member(idOf(bytes))) {
            this.store.insert(bytes);
            this.#took(idOf(bytes), decodeEvent(bytes));
          }
        }
        break;
      default:
        this.#send(Session.answer(this.store, message));
    }
  }

  /** Carry out an event from the device. */
  #took(id: EventId, event: Event): void {
    this.fromDevice.push(event);
    const c = event.content;
    if (c.type === "send") {
      this.write(event.graph, { type: "sent", intent: id });
      this.write(event.graph, { type: "delivered", intent: id });
    } else if (c.type === "wish" && c.subject.type === "account") {
      this.write(this.graph, { type: "fact", subject: c.subject, value: c.value });
    }
  }

  #send(messages: readonly SessionMessage[]): void {
    for (const message of messages) {
      for (const packet of Frame.frames(encodeMessage(message))) {
        this.#device?.sendLosslessPacket(packet);
      }
    }
  }
}
