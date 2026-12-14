import { decodeEvent, encodeEvent } from "./event.ts";
import type { Content, Event } from "./event.ts";
import { idOf } from "./ids.ts";
import type { EventId, GraphId, PublicKey } from "./ids.ts";
import { DecodeError } from "./msgpack.ts";
import { distinctSorted, MAX_EVENT, rankAfter, rankFits } from "./store.ts";
import type { EventStore } from "./store.ts";

/**
 * Event with missing parents. `parents` is the total parent count and `missing` lists unavailable
 * parent IDs.
 */
interface Gap {
  readonly parents: number;
  readonly missing: Set<EventId>;
}

/** A new event in the index, with the bytes for the caller to store. */
export interface Added {
  readonly id: EventId;
  readonly event: Event;
  readonly bytes: Uint8Array;
}

/**
 * Metadata index for events without payload contents. This class tracks event
 * graphs, ranks, graph heads and gaps. The caller stores event payloads.
 */
export class Index {
  readonly #indexed = new Map<EventId, { graph: GraphId; rank: number }>();
  readonly #heads = new Map<GraphId, EventId[]>();

  /** The events waiting for each missing parent. */
  readonly #waiting = new Map<EventId, Set<EventId>>();

  /** Per-graph map of events with missing parents returned by `frontier`. */
  readonly #gaps = new Map<GraphId, Map<EventId, Gap>>();
  readonly #lowest = new Map<GraphId, number>();

  count = 0;

  /** The total size of the encoded events. */
  byteCount = 0;

  /** The events inserted or created since the last `withoutAdded`, in order. */
  #recent: Added[] = [];

  /**
   * Add an event from its bytes. If the index already has it, return null.
   * Otherwise, return the decoded event for the caller to keep. Throws if it
   * isn't an event.
   */
  insert(bytes: Uint8Array): Added | null {
    if (bytes.length > MAX_EVENT) throw new DecodeError("Event too long");
    const id = idOf(bytes);
    if (this.member(id)) return null;
    const event = decodeEvent(bytes);
    if (
      !rankFits(
        event,
        event.parents.flatMap((p) => this.rankOf(p) ?? [])
      )
    ) {
      throw new DecodeError("Rank doesn't follow its parents'");
    }
    this.add(id, event.graph, event.rank, event.parents, bytes.length);
    const added = { id, event, bytes };
    this.#recent.push(added);
    return added;
  }

  /** Create an event after all current graph heads. */
  create(graph: GraphId, author: PublicKey, time: number, content: Content): Added {
    const parents = distinctSorted(this.headsOf(graph));
    const rank = rankAfter(parents.flatMap((p) => this.rankOf(p) ?? []));
    const event: Event = { graph, author, parents, rank, time, content };
    const bytes = encodeEvent(event);
    const id = idOf(bytes);
    this.add(id, graph, rank, parents, bytes.length);
    const added = { id, event, bytes };
    this.#recent.push(added);
    return added;
  }

  /** Get the events inserted or created since the last `withoutAdded`, in order. */
  added(): Added[] {
    return [...this.#recent];
  }

  withoutAdded(): void {
    this.#recent = [];
  }

  /**
   * Add a stored event, which can come in any order. `size` is the length of
   * its bytes. The caller must check that the index doesn't have it yet.
   */
  add(id: EventId, graph: GraphId, rank: number, parents: readonly EventId[], size: number): void {
    const absent = parents.filter((p) => !this.#indexed.has(p));
    const children = [...(this.#waiting.get(id) ?? [])];
    // If an event of this graph came first and has this one as a parent, this
    // one isn't a head.
    const referenced = children.some((c) => this.#indexed.get(c)?.graph === graph);
    const kept = this.headsOf(graph).filter((h) => !parents.includes(h));

    this.#indexed.set(id, { graph, rank });
    this.#heads.set(graph, referenced ? kept : [...kept, id]);
    this.#waiting.delete(id);
    for (const p of absent) {
      let waiting = this.#waiting.get(p);
      if (waiting === undefined) {
        waiting = new Set();
        this.#waiting.set(p, waiting);
      }
      waiting.add(id);
    }
    // Remove this event from the missing parents of its children.
    for (const c of children) {
      const childGraph = this.#indexed.get(c)?.graph;
      if (childGraph === undefined) continue;
      const graphGaps = this.#gaps.get(childGraph);
      const gap = graphGaps?.get(c);
      if (graphGaps === undefined || gap === undefined) continue;
      gap.missing.delete(id);
      if (gap.missing.size === 0) graphGaps.delete(c);
      if (graphGaps.size === 0) this.#gaps.delete(childGraph);
    }
    if (absent.length > 0) {
      let graphGaps = this.#gaps.get(graph);
      if (graphGaps === undefined) {
        graphGaps = new Map();
        this.#gaps.set(graph, graphGaps);
      }
      graphGaps.set(id, { parents: new Set(parents).size, missing: new Set(absent) });
    }
    this.#lowest.set(graph, Math.min(this.#lowest.get(graph) ?? rank, rank));
    this.count++;
    this.byteCount += size;
  }

  member(i: EventId): boolean {
    return this.#indexed.has(i);
  }

  rankOf(i: EventId): number | undefined {
    return this.#indexed.get(i)?.rank;
  }

  graphOf(i: EventId): GraphId | undefined {
    return this.#indexed.get(i)?.graph;
  }

  get graphs(): GraphId[] {
    return [...this.#heads.keys()].sort();
  }

  headsOf(g: GraphId): EventId[] {
    return [...(this.#heads.get(g) ?? [])];
  }

  allHeads(): [GraphId, EventId[]][] {
    return this.graphs.map((g) => [g, this.headsOf(g)]);
  }

  /** Return IDs and ranks of events with missing parents where local history has a gap. */
  frontier(g: GraphId): [EventId, number][] {
    return [...(this.#gaps.get(g)?.keys() ?? [])].sort().flatMap((i) => {
      const rank = this.rankOf(i);
      return rank === undefined ? [] : [[i, rank] as [EventId, number]];
    });
  }

  missing(g: GraphId): EventId[] {
    return distinctSorted(
      [...(this.#gaps.get(g)?.values() ?? [])].flatMap((gap) => [...gap.missing])
    );
  }

  /** For an event at a gap, get the parents that we don't have. */
  lacking(i: EventId): EventId[] {
    return [...(this.#gapOf(i)?.missing ?? [])].sort();
  }

  /** Return true if we have none of the parents of an event at a gap. */
  bare(i: EventId): boolean {
    const gap = this.#gapOf(i);
    return gap !== undefined && gap.missing.size === gap.parents;
  }

  #gapOf(i: EventId): Gap | undefined {
    const graph = this.graphOf(i);
    return graph === undefined ? undefined : this.#gaps.get(graph)?.get(i);
  }

  lowestRank(g: GraphId): number | undefined {
    return this.#lowest.get(g);
  }

  /** Build an index from an event store. */
  static of(store: EventStore): Index {
    const index = new Index();
    for (const g of store.graphIds) {
      for (const [i, e] of store.byRank(g)) {
        index.add(i, e.graph, e.rank, e.parents, store.bytesOf(i)?.length ?? 0);
      }
    }
    return index;
  }
}
