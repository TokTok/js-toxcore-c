// MessagePack encoding and decoding.
//
// Integers use the shortest encoding. A structure is an array of its fields.
// An option is an array of no items or one. An enum is a bare tag or
// `[tag, payload]`.
//
// Reading is strict about types and lengths. We check every length against the
// bytes left before allocating anything. Integers are numbers, so we can only
// read up to 2^53 - 1, except with `Reader.uint64`.

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Check that bytes are UTF-8: no overlong forms, surrogates or code points past U+10FFFF. */
function isUtf8(bytes: Uint8Array): boolean {
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i]!;
    if (b < 0x80) {
      i++;
      continue;
    }
    const n =
      b >= 0xc2 && b <= 0xdf ? 1 : b >= 0xe0 && b <= 0xef ? 2 : b >= 0xf0 && b <= 0xf4 ? 3 : -1;
    if (n < 0 || i + n >= bytes.length) {
      return false;
    }
    // Restrict the second byte range for special UTF-8 lead bytes.
    const second = bytes[i + 1]!;
    const low = b === 0xe0 ? 0xa0 : b === 0xf0 ? 0x90 : 0x80;
    const high = b === 0xed ? 0x9f : b === 0xf4 ? 0x8f : 0xbf;
    if (second < low || second > high) {
      return false;
    }
    for (let k = 2; k <= n; k++) {
      if (((bytes[i + k] ?? 0) & 0xc0) !== 0x80) {
        return false;
      }
    }
    i += n + 1;
  }
  return true;
}

export class DecodeError extends Error {
  override name = "DecodeError";
}

/** Join byte arrays. */
export function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export function utf8(text: string): Uint8Array {
  return encoder.encode(text);
}

function header(byte: number, n: number, width: number): Uint8Array {
  const out = new Uint8Array(1 + width);
  out[0] = byte;
  let rest = n;
  for (let i = width; i > 0; i--) {
    out[i] = rest % 256;
    rest = Math.floor(rest / 256);
  }
  return out;
}

export function uint(n: number | bigint): Uint8Array {
  if (typeof n === "bigint") {
    if (n <= BigInt(Number.MAX_SAFE_INTEGER)) return uint(Number(n));
    const out = new Uint8Array(9);
    out[0] = 0xcf;
    let rest = n;
    for (let i = 8; i > 0; i--) {
      out[i] = Number(rest & 0xffn);
      rest >>= 8n;
    }
    return out;
  }
  if (n < 0x80) return Uint8Array.of(n);
  if (n < 0x100) return header(0xcc, n, 1);
  if (n < 0x10000) return header(0xcd, n, 2);
  if (n < 0x100000000) return header(0xce, n, 4);
  return header(0xcf, n, 8);
}

/** Encode non-negative values the same way as `uint`. */
export function sint(n: number): Uint8Array {
  if (n >= 0) return uint(n);
  if (n >= -32) return Uint8Array.of(n & 0xff);
  const width = n >= -128 ? 1 : n >= -32768 ? 2 : n >= -2147483648 ? 4 : 8;
  const out = new Uint8Array(1 + width);
  const view = new DataView(out.buffer);
  out[0] = { 1: 0xd0, 2: 0xd1, 4: 0xd2, 8: 0xd3 }[width]!;
  if (width === 1) view.setInt8(1, n);
  else if (width === 2) view.setInt16(1, n);
  else if (width === 4) view.setInt32(1, n);
  else {
    const high = Math.floor(n / 2 ** 32);
    view.setInt32(1, high);
    view.setUint32(5, n - high * 2 ** 32);
  }
  return out;
}

export function bool(b: boolean): Uint8Array {
  return Uint8Array.of(b ? 0xc3 : 0xc2);
}

export function str(t: string): Uint8Array {
  const bytes = utf8(t);
  const n = bytes.length;
  const head =
    n < 32
      ? Uint8Array.of(0xa0 | n)
      : n < 0x100
        ? header(0xd9, n, 1)
        : n < 0x10000
          ? header(0xda, n, 2)
          : header(0xdb, n, 4);
  return concat([head, bytes]);
}

export function bin(bytes: Uint8Array): Uint8Array {
  const n = bytes.length;
  const head =
    n < 0x100 ? header(0xc4, n, 1) : n < 0x10000 ? header(0xc5, n, 2) : header(0xc6, n, 4);
  return concat([head, bytes]);
}

function arrayHeader(n: number): Uint8Array {
  return n < 16 ? Uint8Array.of(0x90 | n) : n < 0x10000 ? header(0xdc, n, 2) : header(0xdd, n, 4);
}

export function array(...items: readonly Uint8Array[]): Uint8Array {
  return concat([arrayHeader(items.length), ...items]);
}

/** Encode `[]` or `[value]`. */
export function opt(value: Uint8Array | null): Uint8Array {
  return value === null ? array() : array(value);
}

/** Encode `[]` or `[f(x)]`. */
export function optOf<T>(x: T | null, f: (x: T) => Uint8Array): Uint8Array {
  return opt(x === null ? null : f(x));
}

/** Decode a single value. Trailing bytes are an error. */
export function decodeExact<T>(bytes: Uint8Array, read: (r: Reader) => T): T {
  const reader = new Reader(bytes);
  const value = read(reader);
  if (reader.position !== bytes.length) throw new DecodeError("Trailing bytes after value");
  return value;
}

/**
 * If `old` has more fields than `fresh` (e.g. because a newer version wrote
 * it), append the extra fields to `fresh`. Both must be arrays.
 */
export function carry(old: Uint8Array, fresh: Uint8Array): Uint8Array {
  const oldReader = new Reader(old);
  const had = oldReader.arrayLength();
  const freshReader = new Reader(fresh);
  const has = freshReader.arrayLength();
  if (had <= has) return fresh;
  for (let i = 0; i < has; i++) oldReader.skip();
  return concat([
    arrayHeader(had),
    fresh.subarray(freshReader.position),
    old.subarray(oldReader.position),
  ]);
}

/** MessagePack decoder reading from `bytes`. */
export class Reader {
  readonly bytes: Uint8Array;
  position = 0;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  fail(message: string): never {
    throw new DecodeError(message);
  }

  private peek(): number {
    return this.bytes[this.position] ?? this.fail("Cut short");
  }

  private byte(): number {
    const b = this.peek();
    this.position++;
    return b;
  }

  /** Take the next `n` bytes. We check that they are there before copying. */
  private take(n: number): Uint8Array {
    if (n > this.bytes.length - this.position) this.fail("Cut short");
    const taken = this.bytes.slice(this.position, this.position + n);
    this.position += n;
    return taken;
  }

  private skipBytes(n: number): void {
    if (n > this.bytes.length - this.position) this.fail("Cut short");
    this.position += n;
  }

  /** Read a big-endian word of at most 4 bytes. */
  private small(n: number): number {
    if (n > this.bytes.length - this.position) this.fail("Cut short");
    let w = 0;
    for (let i = 0; i < n; i++) w = w * 256 + this.byte();
    return w;
  }

  /** Read a signed big-endian word of at most 4 bytes. */
  private signed(n: number): number {
    const w = this.small(n);
    return w >= 2 ** (8 * n - 1) ? w - 2 ** (8 * n) : w;
  }

  /** Read 8 bytes, signed or not. Only integers past 2^53 stay bigints. */
  private wide(signed: boolean): number | bigint {
    if (8 > this.bytes.length - this.position) this.fail("Cut short");
    const high = signed ? this.signed(4) : this.small(4);
    const low = this.small(4);
    const w = high * 2 ** 32 + low;
    return high >= -(2 ** 21) && high < 2 ** 21 && Number.isSafeInteger(w)
      ? w
      : BigInt(high) * 2n ** 32n + BigInt(low);
  }

  private integer(): number | bigint {
    const b = this.byte();
    if (b <= 0x7f) return b;
    if (b >= 0xe0) return b - 256;
    switch (b) {
      case 0xcc:
        return this.small(1);
      case 0xcd:
        return this.small(2);
      case 0xce:
        return this.small(4);
      case 0xcf:
        return this.wide(false);
      case 0xd0:
        return this.signed(1);
      case 0xd1:
        return this.signed(2);
      case 0xd2:
        return this.signed(4);
      case 0xd3:
        return this.wide(true);
      default:
        return this.fail("Not an integer");
    }
  }

  uint64(): bigint {
    const n = this.integer();
    return n < 0 ? this.fail("Not an unsigned integer") : BigInt(n);
  }

  uint(): number {
    const n = this.integer();
    if (n < 0) return this.fail("Not an unsigned integer");
    return typeof n === "bigint" ? this.fail("Integer out of range") : n;
  }

  /** Read an unsigned integer that fits in 32 bits. */
  word32(): number {
    const n = this.uint();
    return n > 0xffffffff ? this.fail("Out of range") : n;
  }

  sint(): number {
    const n = this.integer();
    return typeof n === "bigint" ? this.fail("Integer out of range") : n;
  }

  bool(): boolean {
    switch (this.byte()) {
      case 0xc2:
        return false;
      case 0xc3:
        return true;
      default:
        return this.fail("Not a boolean");
    }
  }

  str(): string {
    const b = this.byte();
    const n =
      (b & 0xe0) === 0xa0
        ? b & 0x1f
        : b === 0xd9
          ? this.small(1)
          : b === 0xda
            ? this.small(2)
            : b === 0xdb
              ? this.small(4)
              : this.fail("Not a string");
    const raw = this.take(n);
    return isUtf8(raw) ? decoder.decode(raw) : this.fail("Not UTF-8");
  }

  bin(): Uint8Array {
    const b = this.byte();
    const n =
      b === 0xc4
        ? this.small(1)
        : b === 0xc5
          ? this.small(2)
          : b === 0xc6
            ? this.small(4)
            : this.fail("Not binary");
    return this.take(n);
  }

  /** Read a key, hash or ID. These are always 32 bytes. */
  key(): Uint8Array {
    const k = this.bin();
    return k.length === 32 ? k : this.fail("Not 32 bytes");
  }

  isArray(): boolean {
    const b = this.peek();
    return (b & 0xf0) === 0x90 || b === 0xdc || b === 0xdd;
  }

  arrayLength(): number {
    const b = this.byte();
    const n =
      (b & 0xf0) === 0x90
        ? b & 0x0f
        : b === 0xdc
          ? this.small(2)
          : b === 0xdd
            ? this.small(4)
            : this.fail("Not an array");
    return this.length(n);
  }

  /** Each item takes at least a byte. A length longer than the bytes left can't be right. */
  private length(n: number): number {
    return n > this.bytes.length - this.position ? this.fail("Cut short") : n;
  }

  /** Skip a value and everything nested in it. This doesn't recurse or build the value. */
  skip(): void {
    let n = 1;
    while (n > 0) {
      const b = this.byte();
      n--;
      if (b <= 0x7f || b >= 0xe0 || b === 0xc0 || b === 0xc2 || b === 0xc3) continue;
      if ((b & 0xf0) === 0x90) n += b & 0x0f;
      else if ((b & 0xf0) === 0x80) n += 2 * (b & 0x0f);
      else if ((b & 0xe0) === 0xa0) this.skipBytes(b & 0x1f);
      else {
        switch (b) {
          case 0xdc:
            n += this.small(2);
            break;
          case 0xdd:
            n += this.small(4);
            break;
          case 0xde:
            n += 2 * this.small(2);
            break;
          case 0xdf:
            n += 2 * this.small(4);
            break;
          case 0xc4:
          case 0xd9:
            this.skipBytes(this.small(1));
            break;
          case 0xc5:
          case 0xda:
            this.skipBytes(this.small(2));
            break;
          case 0xc6:
          case 0xdb:
            this.skipBytes(this.small(4));
            break;
          case 0xca:
          case 0xce:
          case 0xd2:
            this.skipBytes(4);
            break;
          case 0xcb:
          case 0xcf:
          case 0xd3:
            this.skipBytes(8);
            break;
          case 0xd7:
            this.skipBytes(9);
            break;
          case 0xcc:
          case 0xd0:
            this.skipBytes(1);
            break;
          case 0xcd:
          case 0xd1:
          case 0xd4:
            this.skipBytes(2);
            break;
          case 0xd5:
            this.skipBytes(3);
            break;
          case 0xd6:
            this.skipBytes(5);
            break;
          case 0xd8:
            this.skipBytes(17);
            break;
          // Extension length, then type and data.
          case 0xc7:
            this.skipBytes(this.small(1) + 1);
            break;
          case 0xc8:
            this.skipBytes(this.small(2) + 1);
            break;
          case 0xc9:
            this.skipBytes(this.small(4) + 1);
            break;
          default:
            this.fail("Not a value");
        }
      }
      this.length(n);
    }
  }

  /** Get the encoded bytes of the next value. */
  raw(): Uint8Array {
    const start = this.position;
    this.skip();
    return this.bytes.slice(start, this.position);
  }

  list<T>(item: (r: Reader) => T): T[] {
    const n = this.arrayLength();
    const out: T[] = [];
    for (let i = 0; i < n; i++) out.push(item(this));
    return out;
  }

  /** Read the fields of an array and skip any extra fields at the end. */
  fields<T>(read: (f: Fields) => T): T {
    const f = new Fields(this, this.arrayLength());
    const value = read(f);
    f.skipRest();
    return value;
  }

  /** Read the fields of an array. Extra fields are an error. */
  tuple<T>(read: (f: Fields) => T): T {
    const f = new Fields(this, this.arrayLength());
    const value = read(f);
    if (f.left !== 0) this.fail("Unexpected fields");
    return value;
  }

  /**
   * Read a bare tag or `[tag, payload]`. We call `unknown` for a bare tag, or
   * if `known` returns undefined (after skipping the payload).
   */
  variant<T>(known: (f: Fields, tag: number) => T | undefined, unknown: (tag: number) => T): T {
    if (!this.isArray()) return unknown(this.uint());
    const f = new Fields(this, this.arrayLength());
    const tag = f.field((r) => r.uint());
    const value = known(f, tag);
    if (value !== undefined) {
      if (f.left !== 0) this.fail("Unexpected fields");
      return value;
    }
    f.skipRest();
    return unknown(tag);
  }

  /**
   * Read a lenient enum, `[kind, [fields]]`. If the fields don't decode, we
   * treat the kind as unknown.
   */
  lenient<T>(known: (f: Fields, kind: number) => T | undefined, unknown: (kind: number) => T): T {
    return this.variant((f, kind) => {
      if (f.left !== 1) return undefined;
      const bytes = f.field((r) => r.raw());
      try {
        return decodeExact(bytes, (r) => r.fields((g) => known(g, kind)));
      } catch (e) {
        if (e instanceof DecodeError) return undefined;
        throw e;
      }
    }, unknown);
  }
}

/** The fields of an array. `left` is the number not read yet. */
export class Fields {
  readonly reader: Reader;
  left: number;

  constructor(reader: Reader, left: number) {
    this.reader = reader;
    this.left = left;
  }

  fail(message: string): never {
    return this.reader.fail(message);
  }

  field<T>(read: (r: Reader) => T): T {
    if (this.left === 0) this.fail("Missing field");
    this.left--;
    return read(this.reader);
  }

  /** Read `[]` as null and `[x]` as x. A missing field (from an older encoding) is also null. */
  optional<T>(read: (r: Reader) => T): T | null {
    if (this.left === 0) return null;
    return this.field((r) => {
      const n = r.arrayLength();
      if (n > 1) r.fail(`An option of ${n} items`);
      return n === 0 ? null : read(r);
    });
  }

  /** Read a flag that was added later. It's false if missing, as in older encodings. */
  laterFlag(): boolean {
    return this.left === 0 ? false : this.field((r) => r.bool());
  }

  /** Read the fields of a structure in the next field. */
  struct<T>(read: (f: Fields) => T): T {
    return this.field((r) => r.fields(read));
  }

  skipRest(): void {
    while (this.left > 0) this.field((r) => r.skip());
  }
}
