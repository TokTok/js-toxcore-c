import type { EventId, GraphId } from "./ids.ts";
import { headsDigest } from "./protocol.ts";
import type { HeadsDigest, SessionMessage } from "./protocol.ts";
import { walk } from "./store.ts";
import type { EventStore } from "./store.ts";

// The sync session. Both ends send a summary and answer the other's summary
// with the heads of the graphs that differ. Each end asks for missing heads
// with a want, and answers wants and history requests from its own store.

/** This keeps replies small. Live events shouldn't wait behind a big reply. */
const MAX_EVENTS_BYTES = 64 * 1024;

const MAX_WANT = 64;

/** Max events in an answer to a history request. */
export const MAX_HISTORY = 500;

export type Heads = readonly (readonly [GraphId, readonly EventId[]])[];

export function summary(store: EventStore): SessionMessage {
  return summaryOf(store.allHeads());
}

/** Make our summary from the heads of each graph. */
export function summaryOf(heads: Heads): SessionMessage {
  return { type: "summary", graphs: heads.map(([g, hs]) => [g, headsDigest(hs)] as const) };
}

/**
 * Get our heads for the graphs that the other side has with different heads,
 * or doesn't have. The other side answers our summary with the heads of the
 * graphs that only it has.
 */
export function headsFor(
  heads: Heads,
  theirs: readonly (readonly [GraphId, HeadsDigest])[]
): SessionMessage[] {
  const digests = new Map(theirs);
  return heads
    .filter(([g, hs]) => digests.get(g) !== headsDigest(hs))
    .map(([graph, hs]) => ({ type: "heads", graph, heads: hs }));
}

/**
 * Answer a summary or heads from our heads and the events we `have`. We
 * answer wants and history requests with a `Reading`.
 */
export function headsAnswer(
  heads: Heads,
  have: (i: EventId) => boolean,
  message: SessionMessage
): SessionMessage[] {
  switch (message.type) {
    case "summary":
      return headsFor(heads, message.graphs);
    case "heads":
      return want(message.heads.filter((i) => !have(i)));
    default:
      return [];
  }
}

export function want(ids: readonly EventId[]): SessionMessage[] {
  const out: SessionMessage[] = [];
  for (let i = 0; i < ids.length; i += MAX_WANT)
    out.push({ type: "want", ids: ids.slice(i, i + MAX_WANT) });
  return out;
}

/** Split events into messages of at most `MAX_EVENTS_BYTES`. A bigger event goes alone. */
export function batches(events: readonly Uint8Array[]): SessionMessage[] {
  const out: SessionMessage[] = [];
  let batch: Uint8Array[] = [];
  let size = 0;
  for (const e of events) {
    if (size + e.length > MAX_EVENTS_BYTES && batch.length > 0) {
      out.push({ type: "events", events: batch });
      batch = [];
      size = 0;
    }
    batch.push(e);
    size += e.length;
  }
  if (batch.length > 0) out.push({ type: "events", events: batch });
  return out;
}

/**
 * Get the replies that only need the store. The caller handles events and
 * facts, as it knows what to accept.
 */
export function answer(store: EventStore, message: SessionMessage): SessionMessage[] {
  switch (message.type) {
    case "summary":
      return headsFor(store.allHeads(), message.graphs);
    case "heads":
      return want(message.heads.filter((i) => !store.member(i)));
    case "want":
      return batches(message.ids.slice(0, MAX_WANT).flatMap((i) => store.bytesOf(i) ?? []));
    case "history":
      return batches(
        store
          .ancestors(message.before, Math.min(message.limit, MAX_HISTORY))
          .filter((i) => store.lookup(i)?.graph === message.graph)
          .flatMap((i) => store.bytesOf(i) ?? [])
      );
    default:
      return [];
  }
}

/**
 * A request that needs the stored event bytes to answer. A want asks for at
 * most `MAX_WANT` events, and a history request for at most `MAX_HISTORY`.
 */
export type Reading =
  | { readonly type: "events"; readonly ids: readonly EventId[] }
  | {
      readonly type: "history";
      readonly graph: GraphId;
      readonly before: readonly EventId[];
      readonly limit: number;
    };

export function reading(message: SessionMessage): Reading | null {
  switch (message.type) {
    case "want":
      return { type: "events", ids: message.ids.slice(0, MAX_WANT) };
    case "history":
      return {
        type: "history",
        graph: message.graph,
        before: message.before,
        limit: Math.min(message.limit, MAX_HISTORY),
      };
    default:
      return null;
  }
}

/** Answer a read from the store with `answer`. */
export function answerRead(store: EventStore, read: Reading): SessionMessage[] {
  return answer(store, read.type === "events" ? { type: "want", ids: read.ids } : read);
}

/** Build an events response from matched bytes in request order. */
export function eventsAnswer(
  ids: readonly EventId[],
  found: ReadonlyMap<EventId, Uint8Array>
): SessionMessage[] {
  return batches(ids.flatMap((i) => found.get(i) ?? []));
}

/** History event entry. `parents` lists known parent IDs with ranks. */
export interface Walked {
  readonly rank: number;
  readonly graph: GraphId;
  readonly bytes: Uint8Array;
  readonly parents: readonly (readonly [EventId, number])[];
}

/**
 * Answer a history request from the events that a read found: the asked
 * events and the ancestors that `EventStore.ancestors` takes. The read doesn't
 * keep the order. We walk the events again here to get the same order.
 */
export function historyAnswer(
  graph: GraphId,
  before: readonly EventId[],
  limit: number,
  found: ReadonlyMap<EventId, Walked>
): SessionMessage[] {
  const ranks = new Map([...found.values()].flatMap((w) => w.parents));
  const parentsOf = (i: EventId): EventId[] => (found.get(i)?.parents ?? []).map(([p]) => p);
  const taken = walk(before.flatMap(parentsOf), limit, (i) => ranks.get(i), parentsOf);
  return batches(
    taken.flatMap((i) => {
      const w = found.get(i);
      return w?.graph === graph ? [w.bytes] : [];
    })
  );
}
