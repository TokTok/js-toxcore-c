import { decodeEvent, encodeEvent } from "./event.ts";
import type { Content, Event } from "./event.ts";
import { compare, idOf } from "./ids.ts";
import type { EventId, GraphId, PublicKey } from "./ids.ts";
import { DecodeError } from "./msgpack.ts";

export const MAX_EVENT = 64 * 1024;

/** Maximum rank bound so adding 1 stays within safe integer precision. */
export const MAX_RANK = 2 ** 53;

/**
 * Return true if the rank is 1 more than the highest rank of the parents. We
 * can only check the `known` ranks of parents. The others may come later, as
 * history pages arrive newest first.
 */
export function rankFits(event: Event, known: readonly number[]): boolean {
  if (event.rank >= MAX_RANK) return false;
  if (known.length === 0) return true;
  const highest = Math.max(...known);
  return known.length === event.parents.length ? event.rank === highest + 1 : event.rank > highest;
}

/** Get the rank of a new event after these parents. */
export function rankAfter(parents: readonly number[]): number {
  return parents.length === 0 ? 0 : Math.max(...parents) + 1;
}

/** Get each ID once, sorted. */
export function distinctSorted<T extends string>(ids: Iterable<T>): T[] {
  return [...new Set(ids)].sort();
}

/** Max-heap priority queue ordered by rank and then event ID. */
class Queue {
  readonly #heap: [number, EventId][] = [];

  static #above(a: [number, EventId], b: [number, EventId]): boolean {
    return a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
  }

  push(item: [number, EventId]): void {
    const heap = this.#heap;
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (!Queue.#above(heap[i]!, heap[up]!)) break;
      [heap[i], heap[up]] = [heap[up]!, heap[i]!];
      i = up;
    }
  }

  pop(): EventId | undefined {
    const heap = this.#heap;
    const top = heap[0];
    const last = heap.pop();
    if (top === undefined || last === undefined || heap.length === 0) return top?.[1];
    heap[0] = last;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let best = i;
      if (l < heap.length && Queue.#above(heap[l]!, heap[best]!)) best = l;
      if (r < heap.length && Queue.#above(heap[r]!, heap[best]!)) best = r;
      if (best === i) break;
      [heap[i], heap[best]] = [heap[best]!, heap[i]!];
      i = best;
    }
    return top[1];
  }
}

/**
 * Walk back from `start` through the parents, taking up to `limit` events,
 * each once. We take the highest rank (then ID) first, and skip events with
 * no known rank.
 */
export function walk(
  start: readonly EventId[],
  limit: number,
  rankOf: (i: EventId) => number | undefined,
  parentsOf: (i: EventId) => readonly EventId[]
): EventId[] {
  const queue = new Queue();
  const seen = new Set<EventId>();
  const push = (i: EventId): void => {
    const r = rankOf(i);
    if (r === undefined || seen.has(i)) return;
    seen.add(i);
    queue.push([r, i]);
  };
  start.forEach(push);
  const found: EventId[] = [];
  while (found.length < limit) {
    const i = queue.pop();
    if (i === undefined) break;
    parentsOf(i).forEach(push);
    found.push(i);
  }
  return found;
}

/** Compare events by rank, then ID. Last-writer-wins applies them in this order. */
export function byRankThenId(a: readonly [EventId, Event], b: readonly [EventId, Event]): number {
  return a[1].rank - b[1].rank || compare(a[0], b[0]);
}

function addTo<K, V>(map: Map<K, Set<V>>, key: K, value: V): void {
  let set = map.get(key);
  if (set === undefined) {
    set = new Set();
    map.set(key, set);
  }
  set.add(value);
}

/**
 * In-memory store of known events and graph heads. We forward raw event bytes
 * unchanged so every device computes identical event IDs.
 */
export class EventStore {
  readonly #events = new Map<EventId, { event: Event; bytes: Uint8Array }>();

  readonly #graphs = new Map<GraphId, EventId[]>();
  readonly #heads = new Map<GraphId, EventId[]>();

  /** The parents of the events in each graph. */
  readonly #referenced = new Map<GraphId, Set<EventId>>();

  /** The events waiting for each parent we don't have yet. */
  readonly #waiting = new Map<EventId, Set<EventId>>();

  /** The events with a parent that we don't have yet, per graph. `frontier` returns these. */
  readonly #gaps = new Map<GraphId, Set<EventId>>();

  /** The lowest rank per graph. */
  readonly #lowest = new Map<GraphId, number>();

  /** The total size of the encoded events. */
  byteCount = 0;

  /** Add an event from its bytes. If the store has it already, this does nothing. Throws if it isn't an event. */
  insert(bytes: Uint8Array): EventId {
    if (bytes.length > MAX_EVENT) throw new DecodeError("Event too long");
    const i = idOf(bytes);
    if (this.member(i)) return i;
    const event = decodeEvent(bytes);
    const known = event.parents.flatMap((p) => this.lookup(p)?.rank ?? []);
    if (!rankFits(event, known)) throw new DecodeError("Rank doesn't follow its parents'");
    this.#add(i, event, bytes);
    return i;
  }

  /** Create an event after all current graph heads. */
  create(graph: GraphId, author: PublicKey, time: number, content: Content): [EventId, Uint8Array] {
    const parents = distinctSorted(this.headsOf(graph));
    const rank = rankAfter(parents.flatMap((p) => this.lookup(p)?.rank ?? []));
    const event: Event = { graph, author, parents, rank, time, content };
    const bytes = encodeEvent(event);
    const i = idOf(bytes);
    this.#add(i, event, bytes);
    return [i, bytes];
  }

  #add(i: EventId, event: Event, bytes: Uint8Array): void {
    const graph = event.graph;
    const refs = this.#referenced.get(graph) ?? new Set<EventId>();
    const absent = event.parents.filter((p) => !this.member(p));
    // The events for which this was the last missing parent.
    const complete = [...(this.#waiting.get(i) ?? [])].filter((c) =>
      (this.lookup(c)?.parents ?? []).every((p) => p === i || this.member(p))
    );
    const kept = this.headsOf(graph).filter((h) => !event.parents.includes(h));

    this.#events.set(i, { event, bytes });
    let ids = this.#graphs.get(graph);
    if (ids === undefined) {
      ids = [];
      this.#graphs.set(graph, ids);
    }
    ids.push(i);
    this.#heads.set(graph, refs.has(i) ? kept : [...kept, i]);
    for (const p of event.parents) addTo(this.#referenced, graph, p);
    this.#waiting.delete(i);
    for (const p of absent) addTo(this.#waiting, p, i);
    for (const c of complete) this.#gaps.get(this.lookup(c)?.graph ?? graph)?.delete(c);
    if (absent.length > 0) addTo(this.#gaps, graph, i);
    this.#lowest.set(graph, Math.min(this.#lowest.get(graph) ?? event.rank, event.rank));
    this.byteCount += bytes.length;
  }

  lookup(i: EventId): Event | undefined {
    return this.#events.get(i)?.event;
  }

  member(i: EventId): boolean {
    return this.#events.has(i);
  }

  bytesOf(i: EventId): Uint8Array | undefined {
    return this.#events.get(i)?.bytes;
  }

  get ids(): Iterable<EventId> {
    return this.#events.keys();
  }

  get count(): number {
    return this.#events.size;
  }

  get graphIds(): GraphId[] {
    return [...this.#graphs.keys()].sort();
  }

  headsOf(g: GraphId): EventId[] {
    return [...(this.#heads.get(g) ?? [])];
  }

  allHeads(): [GraphId, EventId[]][] {
    return [...this.#heads.keys()].sort().map((g) => [g, this.headsOf(g)]);
  }

  countIn(g: GraphId): number {
    return this.#graphs.get(g)?.length ?? 0;
  }

  /** Get the events of a graph, last added first. */
  idsIn(g: GraphId): EventId[] {
    return [...(this.#graphs.get(g) ?? [])].reverse();
  }

  missing(g: GraphId): EventId[] {
    return distinctSorted(
      this.frontier(g).flatMap(([, e]) => e.parents.filter((p) => !this.member(p)))
    );
  }

  /** Return events with missing parents where local history has a gap. */
  frontier(g: GraphId): [EventId, Event][] {
    return [...(this.#gaps.get(g) ?? [])].sort().flatMap((i) => {
      const e = this.lookup(i);
      return e === undefined ? [] : [[i, e] as [EventId, Event]];
    });
  }

  lowestRank(g: GraphId): number | undefined {
    return this.#lowest.get(g);
  }

  /** Get up to `limit` ancestors of the `start` events, newest (highest rank) first. */
  ancestors(start: readonly EventId[], limit: number): EventId[] {
    return walk(
      start.flatMap((i) => this.lookup(i)?.parents ?? []),
      limit,
      (i) => this.lookup(i)?.rank,
      (i) => this.lookup(i)?.parents ?? []
    );
  }

  /** Return events sorted by rank and ID in last-writer-wins order. */
  byRank(g: GraphId): [EventId, Event][] {
    return this.idsIn(g)
      .map((i): [EventId, Event] => [i, this.lookup(i)!])
      .sort(byRankThenId);
  }

  /**
   * Get the events by rank, effective time, then ID. The effective time of an
   * event is never before that of its parents, so a fast clock can't move an
   * event back in history.
   */
  displayOrder(g: GraphId): [EventId, Event][] {
    const ranked = this.byRank(g);
    const effective = new Map<EventId, number>();
    for (const [i, e] of ranked) {
      effective.set(i, Math.max(e.time, ...e.parents.flatMap((p) => effective.get(p) ?? [])));
    }
    return ranked.sort(
      ([i, a], [j, b]) => a.rank - b.rank || effective.get(i)! - effective.get(j)! || compare(i, j)
    );
  }
}
