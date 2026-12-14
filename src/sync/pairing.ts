import { fromHex } from "./ids.ts";

/**
 * A link for adding a device to an account. The home device shows the link. The
 * new device puts the one-time code from the link in its friend request.
 *
 * The link is `tox:<address>?pair=<code>`, both in hex.
 */
export class PairingLink {
  readonly address: string;
  readonly code: string;

  constructor(address: string, code: string) {
    this.address = address;
    this.code = code;
  }

  get requestMessage(): string {
    return `pair:${this.code}`;
  }

  /**
   * Parse a link, or return null if it isn't valid. The address must be 38
   * bytes with a valid checksum, and the code must be 16 bytes.
   */
  static parse(link: string): PairingLink | null {
    const trimmed = link.trim();
    if (!trimmed.startsWith("tox:")) return null;
    const rest = trimmed.slice("tox:".length);
    const at = rest.indexOf("?pair=");
    if (at < 0) return null;
    const address = rest.slice(0, at);
    const code = rest.slice(at + "?pair=".length);
    return address.length === 76 &&
      code.length === 32 &&
      fromHex(code) !== null &&
      checksummed(address)
      ? new PairingLink(address.toUpperCase(), code.toLowerCase())
      : null;
  }
}

/** Check the address checksum. The last 2 bytes are the XOR of every 2-byte pair before them. */
function checksummed(address: string): boolean {
  const bytes = fromHex(address);
  if (bytes?.length !== 38) return false;
  let a = 0;
  let b = 0;
  for (let i = 0; i < 36; i += 2) {
    a ^= bytes[i]!;
    b ^= bytes[i + 1]!;
  }
  return a === bytes[36] && b === bytes[37];
}
