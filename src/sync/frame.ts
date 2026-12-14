import { concat, DecodeError } from "./msgpack.ts";

// Sync messages go in Tox custom lossless packets. A long message takes
// several packets, which we join again.

export const PACKET_ID = 0xb0;

export const MAX_MESSAGE = 1024 * 1024;

const FLAG_FINAL = 1;
const FLAG_FIRST = 2;

/** Tox custom packets allow at most 1373 bytes minus a 2-byte frame header. */
const MAX_PAYLOAD = 1373 - 2;

/**
 * Split a message into frames. We set the first flag on the first frame and
 * the final flag on the last. An empty message takes none.
 */
export function frames(message: Uint8Array): Uint8Array[] {
  const count = Math.ceil(message.length / MAX_PAYLOAD);
  const out: Uint8Array[] = [];
  for (let i = 0; i < count; i++) {
    const flags = (i === 0 ? FLAG_FIRST : 0) | (i === count - 1 ? FLAG_FINAL : 0);
    out.push(
      concat([
        Uint8Array.of(PACKET_ID, flags),
        message.subarray(i * MAX_PAYLOAD, (i + 1) * MAX_PAYLOAD),
      ])
    );
  }
  return out;
}

/** Joins frames back into messages. If a message is too long, we drop the rest of its frames. */
export class Reassembler {
  #parts: Uint8Array[] = [];
  #size = 0;
  #dropping = false;

  /**
   * Add a packet. Return the message once its final frame has arrived, or
   * null before. Throws for packets of other protocols and for messages that
   * are too long.
   */
  push(packet: Uint8Array): Uint8Array | null {
    if (packet.length < 2 || packet[0] !== PACKET_ID) throw new DecodeError("Not a sync packet");
    const flags = packet[1]!;
    const payload = packet.slice(2);
    const final = (flags & FLAG_FINAL) !== 0;
    if ((flags & FLAG_FIRST) !== 0) this.#reset(false);
    // Rest of a message that was too long.
    if (this.#dropping) {
      this.#reset(!final);
      return null;
    }
    if (this.#size + payload.length > MAX_MESSAGE) {
      this.#reset(!final);
      throw new DecodeError("Sync message too long");
    }
    this.#parts.push(payload);
    this.#size += payload.length;
    if (!final) return null;
    const message = concat(this.#parts);
    this.#reset(false);
    return message;
  }

  #reset(drop: boolean): void {
    this.#parts = [];
    this.#size = 0;
    this.#dropping = drop;
  }
}
