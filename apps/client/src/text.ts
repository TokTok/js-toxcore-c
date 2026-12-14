const decoder = new TextDecoder();
const encoder = new TextEncoder();

/** Decode text from a peer. Bytes that aren't UTF-8 become U+FFFD. */
export function decode(bytes: Uint8Array): string {
  return decoder.decode(bytes);
}

/** The length of the text in UTF-8, which is how toxcore counts. */
export function byteLength(text: string): number {
  return encoder.encode(text).length;
}

function isSpace(byte: number | undefined): boolean {
  return byte === 0x20 || byte === 0x0a;
}

/**
 * Cut text into parts of at most `limit` bytes of UTF-8, at a space or line
 * break if there is one in the second half of a part.
 */
export function splitMessage(text: string, limit: number): string[] {
  let bytes = encoder.encode(text);
  const parts: string[] = [];
  while (bytes.length > limit) {
    let cut = limit;
    // Back up to the start of a character: continuation bytes are 10xxxxxx.
    while (((bytes[cut] ?? 0) & 0xc0) === 0x80) {
      cut--;
    }
    let next = cut;
    for (let i = cut; i > limit / 2; i--) {
      if (isSpace(bytes[i])) {
        cut = i;
        next = i + 1;
        break;
      }
    }
    parts.push(decoder.decode(bytes.subarray(0, cut)));
    bytes = bytes.subarray(next);
  }
  parts.push(decoder.decode(bytes));
  return parts;
}

export interface TextLink {
  readonly start: number;
  readonly end: number;
  readonly url: string;
}

// Match URLs starting a word or following an opening delimiter like GitHub
// autolinks.
const CANDIDATES =
  /(^|[\s([{<"'*_~])((?:https?:\/\/|www\.)[^\s<>"]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)/giu;
const WEB = /^(?:https?:\/\/|www\.)/i;
const SCHEME = /^https?:\/\//i;
// No underscores in the last two parts of the domain.
const DOMAIN = /^(?:https?:\/\/)?(?:[\w-]+\.)*[a-z0-9-]+\.[a-z0-9-]+(?:[/?#:]|$)/i;
// Characters dropped from the end of a link. Closing brackets that don't close
// anything in the link are dropped too.
const TRAILING = "?!.,:;*_~'";
const OPENERS: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

function count(text: string, c: string): number {
  return text.split(c).length - 1;
}

function trimmed(candidate: string): string {
  let link = candidate;
  while (link !== "") {
    const last = link.at(-1)!;
    const opener = OPENERS[last];
    if (
      !TRAILING.includes(last) &&
      (opener === undefined || count(link, last) <= count(link, opener))
    ) {
      break;
    }
    link = link.slice(0, -1);
  }
  return link;
}

function link(start: number, candidate: string): TextLink | null {
  if (!WEB.test(candidate)) {
    if (candidate.endsWith("-") || candidate.endsWith("_")) {
      return null;
    }
    return { start, end: start + candidate.length, url: `mailto:${candidate}` };
  }
  const text = trimmed(candidate);
  if (!DOMAIN.test(text)) {
    return null;
  }
  return { start, end: start + text.length, url: SCHEME.test(text) ? text : `https://${text}` };
}

/** Find the web links and email addresses in a text, in order. */
export function findLinks(text: string): TextLink[] {
  return [...text.matchAll(CANDIDATES)].flatMap((m) => {
    const found = link(m.index + m[1]!.length, m[2]!);
    return found === null ? [] : [found];
  });
}

/** A run of quoted or unquoted lines in a message. */
export interface TextPart {
  readonly text: string;
  readonly quote: boolean;
}

/**
 * Split a text into quoted and unquoted parts. Quoted lines start with `> `,
 * or are just `>` for an empty line. Faces like `>_<` stay text. A message of
 * only empty quotes stays text too, because otherwise it would show nothing.
 */
export function textParts(text: string): TextPart[] {
  const parts: { text: string; quote: boolean }[] = [];
  for (const line of text.split("\n")) {
    const quote = line.startsWith("> ") || line === ">";
    const shown = quote ? line.slice(line.startsWith("> ") ? 2 : 1) : line;
    const last = parts.at(-1);
    if (last?.quote === quote) {
      last.text += `\n${shown}`;
    } else {
      parts.push({ text: shown, quote });
    }
  }
  return parts.every((p) => p.quote && p.text.trim() === "") ? [{ text, quote: false }] : parts;
}

/** Remove the quoted lines from a text. A text that is only quotes stays whole. */
export function unquoted(text: string): string {
  const rest = textParts(text)
    .filter((p) => !p.quote)
    .map((p) => p.text)
    .join("\n");
  return rest === "" ? text : rest;
}

/** Put `> ` before each line of a text. */
export function quoted(text: string): string {
  return text
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
}

/** The name and text of a message that a bot relayed from another network. */
export interface Relayed {
  readonly name: string;
  readonly text: string;
}

/**
 * Parse the name and text of a message that a bot relayed as `<name> text`.
 * Return null if the text isn't in that form. Names may contain `> `, so we
 * pick the longest of `names` that the text starts with. Otherwise, the name
 * ends at the first `> `.
 */
export function relayed(names: readonly string[], text: string): Relayed | null {
  if (!text.startsWith("<")) {
    return null;
  }
  const rest = text.slice(1);
  const known = names
    .filter((n) => n !== "" && rest.startsWith(`${n}> `))
    .reduce((a, n) => Math.max(a, n.length), -1);
  const end = known >= 0 ? known : rest.indexOf("> ");
  if (end < 0) {
    return null;
  }
  const name = rest.slice(0, end);
  const said = rest.slice(end + 2);
  return name === "" || said === "" ? null : { name, text: said };
}

/**
 * Get a text as chats show it. Text stops at a zero byte, so we show each zero
 * byte as `\0`. With `hideAfterZero`, we only show the size of the text after
 * the first zero byte, e.g. `hi\0[12 bytes]`.
 */
export function shownText(text: string, hideAfterZero: boolean): string {
  const zero = text.indexOf("\0");
  if (zero < 0) {
    return text;
  }
  if (!hideAfterZero) {
    return text.replaceAll("\0", "\\0");
  }
  return `${text.slice(0, zero)}\\0[${byteLength(text.slice(zero + 1))} bytes]`;
}

/** A place on Earth. A message holds one as `geo:latitude,longitude`. */
export interface Location {
  readonly latitude: number;
  readonly longitude: number;
}

const GEO = /^geo:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/;

/** Parse a text as a location. Return null unless the whole message is a location. */
export function location(text: string): Location | null {
  const match = GEO.exec(text);
  if (match === null) {
    return null;
  }
  const latitude = Number(match[1]);
  const longitude = Number(match[2]);
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null;
}

/**
 * Write a location as a `geo:` URI, rounded to 6 decimals. That's about 10 cm,
 * more precise than any phone.
 */
export function geoUri({ latitude, longitude }: Location): string {
  return `geo:${latitude.toFixed(6)},${longitude.toFixed(6)}`;
}

/** Messages of only up to this many emoji are shown large. */
const MAX_EMOJI = 3;

const VS16 = 0xfe0f;
const ZWJ = 0x200d;
const KEYCAP = 0x20e3;
const KEYCAPS = new Set(Array.from("0123456789#*", (c) => c.codePointAt(0)!));

function regional(c: number): boolean {
  return c >= 0x1f1e6 && c <= 0x1f1ff;
}

function tone(c: number): boolean {
  return c >= 0x1f3fb && c <= 0x1f3ff;
}

function tag(c: number): boolean {
  return c >= 0xe0020 && c <= 0xe007f;
}

type Range = readonly [number, number];

function inAny(c: number, ranges: readonly Range[]): boolean {
  return ranges.some(([a, b]) => c >= a && c <= b);
}

/** The `Extended_Pictographic` ranges found on emoji keyboards. */
const PICTOGRAPHIC: readonly Range[] = [
  [0xa9, 0xa9],
  [0xae, 0xae],
  [0x203c, 0x203c],
  [0x2049, 0x2049],
  [0x2122, 0x2122],
  [0x2139, 0x2139],
  [0x2194, 0x2199],
  [0x21a9, 0x21aa],
  [0x231a, 0x231b],
  [0x2328, 0x2328],
  [0x23cf, 0x23cf],
  [0x23e9, 0x23f3],
  [0x23f8, 0x23fa],
  [0x24c2, 0x24c2],
  [0x25aa, 0x25ab],
  [0x25b6, 0x25b6],
  [0x25c0, 0x25c0],
  [0x25fb, 0x25fe],
  [0x2600, 0x27bf],
  [0x2934, 0x2935],
  [0x2b05, 0x2b07],
  [0x2b1b, 0x2b1c],
  [0x2b50, 0x2b50],
  [0x2b55, 0x2b55],
  [0x3030, 0x3030],
  [0x303d, 0x303d],
  [0x3297, 0x3297],
  [0x3299, 0x3299],
];

function pictographic(c: number): boolean {
  return (c >= 0x1f000 && c <= 0x1faff && !regional(c) && !tone(c)) || inAny(c, PICTOGRAPHIC);
}

const TEXT_STYLE_SINCE_1F000 = new Set([
  0x1f170, 0x1f171, 0x1f17e, 0x1f17f, 0x1f202, 0x1f237, 0x1f321,
]);

const EMOJI_STYLE: readonly Range[] = [
  [0x231a, 0x231b],
  [0x23e9, 0x23ec],
  [0x23f0, 0x23f0],
  [0x23f3, 0x23f3],
  [0x25fd, 0x25fe],
  [0x2614, 0x2615],
  [0x2648, 0x2653],
  [0x267f, 0x267f],
  [0x2693, 0x2693],
  [0x26a1, 0x26a1],
  [0x26aa, 0x26ab],
  [0x26bd, 0x26be],
  [0x26c4, 0x26c5],
  [0x26ce, 0x26ce],
  [0x26d4, 0x26d4],
  [0x26ea, 0x26ea],
  [0x26f2, 0x26f3],
  [0x26f5, 0x26f5],
  [0x26fa, 0x26fa],
  [0x26fd, 0x26fd],
  [0x2705, 0x2705],
  [0x270a, 0x270b],
  [0x2728, 0x2728],
  [0x274c, 0x274c],
  [0x274e, 0x274e],
  [0x2753, 0x2755],
  [0x2757, 0x2757],
  [0x2795, 0x2797],
  [0x27b0, 0x27b0],
  [0x27bf, 0x27bf],
  [0x2b1b, 0x2b1c],
  [0x2b50, 0x2b50],
  [0x2b55, 0x2b55],
];

/** Pictographs that show as emoji without the presentation selector. */
function presentsAsEmoji(c: number): boolean {
  return c >= 0x1f000 ? !TEXT_STYLE_SINCE_1F000.has(c) : inAny(c, EMOJI_STYLE);
}

/** Get the end of the pictograph at `start`, with any skin tone, presentation selector or flag tags. */
function modified(points: readonly number[], start: number): number | null {
  const c = points[start]!;
  const next = points[start + 1];
  // Text-style pictographs are only emoji with the selector or a skin tone.
  if (next !== VS16 && !presentsAsEmoji(c) && (next === undefined || !tone(next))) {
    return null;
  }
  let at = start + 1;
  while (at < points.length && (tone(points[at]!) || points[at] === VS16 || tag(points[at]!))) {
    at++;
  }
  return at;
}

/** Find the end of the pictograph at `start`, including modifiers and joined pictographs. */
function joined(points: readonly number[], start: number): number | null {
  let at = modified(points, start);
  while (at !== null && points[at] === ZWJ && pictographic(points[at + 1] ?? 0)) {
    at = modified(points, at + 1);
  }
  return at;
}

/** Get the end of the emoji at `start`. Return null if there's no emoji there. */
function emojiEnd(points: readonly number[], start: number): number | null {
  const c = points[start]!;
  if (regional(c)) {
    // A flag: 2 regional indicators.
    return regional(points[start + 1] ?? 0) ? start + 2 : null;
  }
  if (KEYCAPS.has(c)) {
    let at = start + 1;
    while (points[at] === VS16) {
      at++;
    }
    return points[at] === KEYCAP ? at + 1 : null;
  }
  return pictographic(c) ? joined(points, start) : null;
}

/** Whether a text is 1 to 3 emoji and nothing else. */
export function emojiOnly(text: string): boolean {
  const points = Array.from(text, (c) => c.codePointAt(0)!);
  let at = 0;
  let found = 0;
  while (at < points.length) {
    if (found === MAX_EMOJI) {
      return false;
    }
    const end = emojiEnd(points, at);
    if (end === null) {
      return false;
    }
    at = end;
    found++;
  }
  return found > 0;
}
