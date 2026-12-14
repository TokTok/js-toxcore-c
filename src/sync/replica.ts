import type { Content } from "./event.ts";
import { Index } from "./event-index.ts";
import type { Added } from "./event-index.ts";
import { Facts } from "./fact.ts";
import { accountGraph, compare, idOf } from "./ids.ts";
import type { EventId, GraphId, PublicKey } from "./ids.ts";
import { DecodeError } from "./msgpack.ts";
import { syncsAccounts } from "./protocol.ts";
import type { SessionMessage } from "./protocol.ts";
import { answerRead, headsAnswer, MAX_HISTORY, reading, summaryOf, want } from "./session.ts";
import { distinctSorted } from "./store.ts";
import type { EventStore } from "./store.ts";

/**
 * The number of events in a page of history. We start a conversation from its
 * latest page, and ask for older pages when needed.
 */
export const HISTORY_PAGE = 50;

/** An event we wrote. `messages` go to the home. */
export interface Authored extends Added {
  readonly messages: SessionMessage[];
}

/**
 * Device replica of an account. The home device runs the account on Tox.
 * `index` indexes stored events. Apps persist events in storage and read from
 * storage. Test replicas created from a store populate `kept` with all events.
 */
export class Replica {
  readonly device: PublicKey;
  readonly account: GraphId;
  readonly index: Index;
  readonly kept: EventStore | null;

  inSession = false;

  /**
   * Feature bitmask from the latest home hello or 0 before any hello arrives.
   */
  features = 0n;

  /** We asked for the latest page of these conversations in this session. */
  readonly #paged = new Set<GraphId>();

  /** Map graphs with pending home responses to the terminating event ID. */
  readonly #asking = new Map<GraphId, EventId>();

  /** We asked for the ancestors of these events in this session. */
  readonly #below = new Set<EventId>();

  /** Parent event IDs requested during this session. */
  readonly #wanted = new Set<EventId>();

  readonly live = new Facts();

  constructor(device: PublicKey, home: PublicKey, index: Index, kept: EventStore | null = null) {
    this.device = device;
    this.account = accountGraph(home);
    this.index = index;
    this.kept = kept;
  }

  /** Make a replica that keeps all events in memory. Tests use this. */
  static of(device: PublicKey, home: PublicKey, store: EventStore): Replica {
    return new Replica(device, home, Index.of(store), store);
  }

  offline(): void {
    this.#forget();
    this.inSession = false;
  }

  /** Forget what we asked the home. A new session starts with this. */
  #forget(): void {
    this.#paged.clear();
    this.#asking.clear();
    this.#below.clear();
    this.#wanted.clear();
  }

  /**
   * Create an event by us, and get the messages to send the home for it.
   * Outside a session, we send nothing, as the summaries in the next session
   * catch up.
   */
  author(g: GraphId, time: number, content: Content): Authored {
    const added = this.index.create(g, this.device, time, content);
    this.kept?.insert(added.bytes);
    return {
      ...added,
      messages: this.inSession ? [{ type: "events", events: [added.bytes] }] : [],
    };
  }

  received(message: SessionMessage): SessionMessage[] {
    if (message.type === "hello") {
      this.#forget();
      this.features = message.features;
      this.inSession = syncsAccounts(message.features);
      if (!this.inSession) return [];
      // Ask again about old gaps, e.g. if we stopped in the middle of catching
      // up. If we already have the home's heads, nothing else in the session
      // would make us ask.
      return [
        summaryOf(this.index.allHeads()),
        ...this.index.graphs.flatMap((g) => this.#forGraph(g, false)),
      ];
    }
    if (!this.inSession) return [];
    switch (message.type) {
      case "events":
        return this.#addEvents(message.events);
      case "facts":
        if (message.all) this.live.clear();
        this.live.update(message.facts);
        return [];
      default: {
        const read = reading(message);
        if (read === null)
          return headsAnswer(this.index.allHeads(), (i) => this.index.member(i), message);
        return this.kept === null ? [] : answerRead(this.kept, read);
      }
    }
  }

  /**
   * Ask for the page before the oldest events that we have of a conversation.
   * The answer comes as events. We ask nothing outside a session, once we have
   * all of it, or while the home is still answering us about the
   * conversation. We also ask nothing if the last page brought no older
   * events.
   */
  older(g: GraphId): SessionMessage[] {
    const ids = this.index.frontier(g).map(([i]) => i);
    return this.inSession && !this.#asking.has(g) && ids.some((i) => !this.#below.has(i))
      ? this.#history(g, ids, HISTORY_PAGE)
      : [];
  }

  /** Ask for the ancestors of `ids`. */
  #history(g: GraphId, ids: readonly EventId[], limit: number): SessionMessage[] {
    for (const i of ids) this.#below.add(i);
    return this.#asked(g, ids, [{ type: "history", graph: g, before: ids, limit }]);
  }

  /**
   * Query the home for `ids` in graph `g`. The home responds in request order.
   * We append a sentinel request for the newest local event. Receiving that
   * sentinel confirms prior responses are complete. We pause further queries
   * for graph `g` until then because pending responses may fill existing gaps.
   */
  #asked(g: GraphId, ids: readonly EventId[], messages: SessionMessage[]): SessionMessage[] {
    let end: [number, EventId] | null = null;
    for (const i of ids) {
      const rank = this.index.rankOf(i);
      if (rank === undefined) continue;
      if (end === null || rank > end[0] || (rank === end[0] && compare(i, end[1]) > 0))
        end = [rank, i];
    }
    if (end === null) return [];
    this.#asking.set(g, end[1]);
    return [...messages, { type: "want", ids: [end[1]] }];
  }

  #addEvents(events: readonly Uint8Array[]): SessionMessage[] {
    // Graph IDs for all received events including duplicates.
    const came: GraphId[] = [];
    const grew = new Set<GraphId>();
    for (const bytes of events) {
      const held = this.index.graphOf(idOf(bytes));
      if (held !== undefined) {
        came.push(held);
        continue;
      }
      let added: Added | null;
      try {
        added = this.index.insert(bytes);
      } catch (e) {
        if (e instanceof DecodeError) continue;
        throw e;
      }
      if (added === null) continue;
      came.push(added.event.graph);
      grew.add(added.event.graph);
    }
    if (this.kept !== null) {
      for (const bytes of events) {
        try {
          this.kept.insert(bytes);
        } catch (e) {
          if (!(e instanceof DecodeError)) throw e;
        }
      }
    }
    const ended = new Set(events.map(idOf));
    for (const [g, end] of this.#asking) if (ended.has(end)) this.#asking.delete(g);
    // Each graph once. The graph of the newest event goes first.
    return [...new Set(came.reverse())].flatMap((g) => this.#forGraph(g, grew.has(g)));
  }

  /**
   * Get the next requests for a graph after events came for it.
   *
   * If we have none of the parents of an event, we ask for its history, once.
   * If we have some of the parents, a history request would walk through those
   * again. For such events, we ask for the missing parents by ID instead (once
   * each). We also ask by ID for parents that a history request didn't bring.
   */
  #forGraph(g: GraphId, grown: boolean): SessionMessage[] {
    if (this.#asking.has(g)) return [];
    const ids = this.#gap(g);
    if (ids.length === 0) {
      if (grown && g !== this.account && !this.#paged.has(g)) {
        this.#paged.add(g);
        return this.#history(g, this.index.headsOf(g), HISTORY_PAGE);
      }
      return [];
    }
    const fresh = ids.filter((i) => this.index.bare(i) && !this.#below.has(i));
    const rest = ids.filter((i) => !(this.index.bare(i) && !this.#below.has(i)));
    const byId = rest.filter((i) => this.index.lacking(i).some((p) => !this.#wanted.has(p)));
    const parents = distinctSorted(
      byId.flatMap((i) => this.index.lacking(i)).filter((p) => !this.#wanted.has(p))
    );
    if (parents.length === 0) return this.#history(g, fresh, MAX_HISTORY);
    for (const p of parents) this.#wanted.add(p);
    return this.#asked(g, byId, want(parents));
  }

  /**
   * Get the events at a gap in `g`. For a conversation, we skip events at the
   * lowest rank we have. Their history comes in pages from `older`.
   */
  #gap(g: GraphId): EventId[] {
    const oldest = g === this.account ? undefined : this.index.lowestRank(g);
    return this.index
      .frontier(g)
      .filter(([, rank]) => oldest === undefined || rank > oldest)
      .map(([i]) => i);
  }
}
