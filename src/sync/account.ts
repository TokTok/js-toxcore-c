import type { Content } from "./event.ts";
import { Facts } from "./fact.ts";
import { chatKey, compare } from "./ids.ts";
import type { ChatId, ChatKind, EventId, GraphId, PublicKey } from "./ids.ts";
import { scopeKey, settingKind } from "./setting.ts";
import type { Kept, Scope } from "./setting.ts";
import type { EventStore } from "./store.ts";

// We derive account state from events in the account graph.

export interface Friend {
  readonly wanted: boolean;
  /** Friend request message stored until answered. */
  readonly request: string | null;
}

/**
 * The chat `chat` shown as part of the chat `into`. A bot relays messages
 * between the two chats, with key `bot` in this chat and `intoBot` in `into`.
 */
export interface Merge {
  readonly chat: ChatId;
  readonly bot: PublicKey;
  readonly into: ChatId;
  readonly intoBot: PublicKey;
}

export type InviteStatus =
  | { readonly type: "pending" }
  /** We accepted the invite, but the home has not joined. */
  | { readonly type: "joining" }
  | { readonly type: "joined"; readonly chat: ChatId }
  /** The home couldn't join. `needsPassword` is true if the password was missing or wrong. */
  | { readonly type: "failed"; readonly needsPassword: boolean }
  | { readonly type: "declined" };

export interface Invite {
  readonly from: PublicKey;
  readonly kind: ChatKind;
  readonly name: string;
  readonly data: Uint8Array;
  readonly status: InviteStatus;
  /** The password from the last accept. */
  readonly password: string | null;
  /** The chat the home joined. This stays set even if a later join fails. */
  readonly chat: ChatId | null;
}

/** Return true if accepting can still join a chat. Once the home has joined with an invite, it's used up. */
export function isOpen(invite: Invite): boolean {
  switch (invite.status.type) {
    case "pending":
    case "joining":
      return true;
    case "failed":
      return invite.chat === null;
    default:
      return false;
  }
}

/** Setting entry for a specific scope. */
export interface ScopedSetting {
  readonly scope: Scope;
  readonly kind: number;
  readonly setting: Kept;
}

export class AccountState {
  /** Persisted facts. Ephemeral live facts exist in active sessions. */
  readonly facts = new Facts();
  readonly friends = new Map<PublicKey, Friend>();

  /** Merges by the `chatKey` of the merged chat. */
  readonly merges = new Map<string, Merge>();

  /** Relay bots by the `chatKey` of their chat. */
  readonly relayBots = new Map<string, { readonly chat: ChatId; readonly bot: PublicKey }>();

  /** Last read event rank and ID per conversation. */
  readonly read = new Map<GraphId, readonly [number, EventId]>();

  /** Settings by `scopeKey` and kind. */
  readonly settings = new Map<string, Map<number, ScopedSetting>>();

  /** Map `chatInvite` event IDs to invites. */
  readonly invites = new Map<EventId, Invite>();

  /** Map public keys to device names. */
  readonly devices = new Map<PublicKey, string>();

  /** The chat the home founded or joined for each `newChat` and `joinChat` event. Null if Tox refused. */
  readonly chats = new Map<EventId, ChatId | null>();

  get joinedChats(): ChatId[] {
    return this.facts
      .all()
      .flatMap(([s, v]) => (s.type === "chat" && v.type === "joined" && v.joined ? [s.chat] : []));
  }

  /** Apply an event. Call this after all events of lower rank. */
  apply(i: EventId, c: Content): void {
    switch (c.type) {
      case "fact":
        this.facts.set(c.subject, c.value);
        break;
      case "wantFriend":
        this.friends.set(c.pk, { wanted: true, request: null });
        break;
      case "unwantFriend":
        this.friends.set(c.pk, { wanted: false, request: null });
        break;
      case "readUpTo": {
        const old = this.read.get(c.graph);
        if (
          old === undefined ||
          c.rank > old[0] ||
          (c.rank === old[0] && compare(c.event, old[1]) > 0)
        ) {
          this.read.set(c.graph, [c.rank, c.event]);
        }
        break;
      }
      case "friendRequest":
        this.friends.set(c.pk, {
          wanted: this.friends.get(c.pk)?.wanted ?? false,
          request: c.message,
        });
        break;
      case "mergeChat":
        if (c.merged)
          this.merges.set(chatKey(c.chat), {
            chat: c.chat,
            bot: c.bot,
            into: c.into,
            intoBot: c.intoBot,
          });
        else this.merges.delete(chatKey(c.chat));
        break;
      case "relayBot":
        if (c.relays) this.relayBots.set(chatKey(c.chat), { chat: c.chat, bot: c.bot });
        else this.relayBots.delete(chatKey(c.chat));
        break;
      case "setting": {
        const key = scopeKey(c.scope);
        let kinds = this.settings.get(key);
        if (kinds === undefined) {
          kinds = new Map();
          this.settings.set(key, kinds);
        }
        const kind = settingKind(c.setting.value);
        kinds.set(kind, { scope: c.scope, kind, setting: c.setting });
        break;
      }
      case "clearSetting": {
        const key = scopeKey(c.scope);
        const kinds = this.settings.get(key);
        if (kinds !== undefined) {
          kinds.delete(c.kind);
          if (kinds.size === 0) this.settings.delete(key);
        }
        break;
      }
      case "chatInvite":
        this.invites.set(i, {
          from: c.from,
          kind: c.kind,
          name: c.name,
          data: c.invite,
          status: { type: "pending" },
          password: null,
          chat: null,
        });
        break;
      case "answerInvite":
        this.#invited(c.invite, (v) => ({
          ...v,
          status: c.join ? { type: "joining" } : { type: "declined" },
          password: c.password,
        }));
        break;
      case "inviteJoined":
        this.#invited(c.invite, (v) => ({
          ...v,
          status:
            c.chat === null
              ? { type: "failed", needsPassword: c.needsPassword }
              : { type: "joined", chat: c.chat },
          chat: c.chat ?? v.chat,
        }));
        break;
      case "device":
        this.devices.set(c.pk, c.name);
        break;
      case "deviceGone":
        this.devices.delete(c.pk);
        break;
      case "chatJoined":
        this.chats.set(c.intent, c.chat);
        break;
      default:
        break;
    }
  }

  #invited(invite: EventId, f: (v: Invite) => Invite): void {
    const v = this.invites.get(invite);
    if (v !== undefined) this.invites.set(invite, f(v));
  }

  /** Build the state from events in rank order, so the last writer wins. */
  static of(g: GraphId, store: EventStore): AccountState {
    const state = new AccountState();
    for (const [i, e] of store.byRank(g)) state.apply(i, e.content);
    return state;
  }
}
