import { ADDRESS_SIZE } from "js-toxcore-c";

import { fromHex } from "./hex.ts";

/**
 * Parse a Tox ID in hex, with or without the `tox:` prefix of QR codes and
 * links. Returns `undefined` for anything else. Toxcore checks the checksum.
 */
export function parseToxId(text: string): Uint8Array | undefined {
  const hex = text.trim().replace(/^tox:/i, "");
  if (hex.length !== ADDRESS_SIZE * 2 || !/^[0-9A-Fa-f]*$/.test(hex)) {
    return undefined;
  }
  return fromHex(hex);
}
