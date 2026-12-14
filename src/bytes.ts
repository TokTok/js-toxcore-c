const encoder = new TextEncoder();

/** Text to send. Strings are sent as UTF-8. */
export type Text = string | Uint8Array;

export function toBytes(text: Text): Uint8Array {
  return typeof text === "string" ? encoder.encode(text) : text;
}

export function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}
