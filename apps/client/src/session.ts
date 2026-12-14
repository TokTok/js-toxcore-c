import {
  FileKind,
  type Conference,
  type Friend,
  type Group,
  type GroupRole,
  type Tox,
  type ToxEvent,
  type UserStatus,
} from "js-toxcore-c";

import { Avatars } from "./avatars.ts";
import { AVCalls } from "./calls.ts";
import { ConferenceConversation, FriendConversation, GroupConversation } from "./conversations.ts";
import { fromHex, toHex } from "./hex.ts";
import {
  CALL_TAG,
  compareLast,
  Observable,
  title,
  type Chat,
  type Contact,
  type GroupContact,
  type Open,
  type Platform,
  type Role,
  type Session,
  type SessionState,
} from "./model.ts";
import { networkChanged, toxOptions } from "./store.ts";
import type { Invite, Mute, Request, Settings, Store } from "./store.ts";
import { decode } from "./text.ts";

export * from "./model.ts";

const TOX_ROLES: Record<Role, GroupRole> = {
  founder: "FOUNDER",
  moderator: "MODERATOR",
  user: "USER",
  observer: "OBSERVER",
};

/** Toxcore needs a non-empty name. */
function nameOr(name: string): string {
  return name === "" ? "Tox User" : name;
}

/**
 * A running Tox with its profile and chats in a store. It runs the event loop
 * and keeps the state for the UI. `open` makes the Tox, again whenever the
 * settings change.
 */
export class LocalSession implements Session {
  readonly #open: Open;
  #tox: Tox;
  readonly #store: Store;
  readonly #platform: Platform;
  readonly #friends = new Map<string, FriendConversation>();
  readonly #groups = new Map<string, GroupConversation>();
  readonly #conferences = new Map<string, ConferenceConversation>();
  readonly #state: Observable<SessionState>;
  readonly #avatars: Avatars;
  #calls: AVCalls;
  #saving = false;
  #disposed = false;

  constructor(store: Store, open: Open, platform: Platform) {
    this.#open = open;
    this.#store = store;
    this.#platform = platform;
    this.#avatars = new Avatars(store, platform.files, `${platform.dir}/avatars`, (key) =>
      this.#friends.get(key)?.update({ avatar: this.#avatars.path(key) })
    );
    platform.setStayConnected(store.settings.stayConnected);
    const tox = this.#start(store.settings);
    this.#tox = tox;
    this.#calls = this.#callsOf(tox);
    for (const friend of tox.friends()) {
      this.#addFriend(friend);
    }
    for (const group of tox.groups()) {
      this.#addGroup(group);
    }
    for (const conference of tox.conferences()) {
      this.#addConference(conference);
    }
    this.#state = new Observable<SessionState>({
      address: toHex(tox.address),
      name: decode(tox.name),
      statusMessage: decode(tox.statusMessage),
      status: tox.status,
      connection: "NONE",
      avatar: this.#avatars.path(toHex(tox.publicKey)),
      settings: store.settings,
      contacts: this.#contacts(),
      groups: this.#groupContacts(),
      requests: store.requests,
      invites: store.invites,
      linked: null,
      call: null,
    });
    // Save a new profile right away to keep the Tox ID.
    this.#save();
  }

  readonly subscribe = (listener: () => void): (() => void) => this.#state.subscribe(listener);

  readonly snapshot = (): SessionState => this.#state.snapshot();

  chat(publicKey: string): Chat | undefined {
    return this.#friends.get(publicKey);
  }

  groupChat(chatId: string): Chat | undefined {
    return this.#groups.get(chatId) ?? this.#conferences.get(chatId);
  }

  setSettings(settings: Settings): void {
    const old = this.snapshot().settings;
    this.#store.saveSettings(settings);
    this.#platform.setStayConnected(settings.stayConnected);
    if (!networkChanged(old, settings)) {
      this.#update({ settings });
      return;
    }
    this.#save();
    for (const friend of this.#friends.values()) {
      friend.stop();
    }
    this.#calls[Symbol.dispose]();
    this.#tox[Symbol.dispose]();
    this.#tox = this.#start(settings);
    this.#calls = this.#callsOf(this.#tox);
    for (const friend of this.#tox.friends()) {
      this.#friends.get(toHex(friend.publicKey))?.rebind(friend);
    }
    for (const group of this.#tox.groups()) {
      this.#groups.get(toHex(group.chatId))?.rebind(group);
    }
    for (const conference of this.#tox.conferences()) {
      this.#conferences.get(toHex(conference.id))?.rebind(conference);
    }
    this.#update({ settings, connection: "NONE" });
  }

  onScreen(): void {
    for (const conversation of this.#all()) {
      conversation.shown();
    }
  }

  setName(name: string): void {
    this.#tox.setName(name);
    this.#update({ name });
    this.#save();
  }

  setStatusMessage(statusMessage: string): void {
    this.#tox.setStatusMessage(statusMessage);
    this.#update({ statusMessage });
    this.#save();
  }

  setStatus(status: UserStatus): void {
    this.#tox.setStatus(status);
    this.#update({ status });
    this.#save();
  }

  savedata(): Uint8Array {
    return this.#tox.savedata;
  }

  setAvatar(png: Uint8Array | null): void {
    const online = [...this.#friends.values()]
      .filter((f) => f.summary.connection !== "NONE")
      .map((f) => f.friend);
    this.#avatars.setOwn(this.#selfKey(), png, online);
    this.#update({ avatar: this.#avatars.path(this.#selfKey()) });
  }

  #selfKey(): string {
    return toHex(this.#tox.publicKey);
  }

  addFriend(address: Uint8Array, message: string): void {
    this.#befriend(this.#tox.friendAdd(address, message));
  }

  accept(publicKey: string): void {
    this.#befriend(this.#tox.friendAddNorequest(fromHex(publicKey)));
  }

  decline(publicKey: string): void {
    this.#setRequests(this.snapshot().requests.filter((r) => r.publicKey !== publicKey));
  }

  setNickname(publicKey: string, nickname: string): void {
    const conversation = this.#friends.get(publicKey);
    if (conversation === undefined) {
      return;
    }
    this.#store.setNickname(publicKey, nickname);
    conversation.update({ nickname });
  }

  setHideAfterZero(publicKey: string, hide: boolean): void {
    const conversation = this.#friends.get(publicKey);
    if (conversation !== undefined) {
      this.#store.setHideAfterZero(publicKey, hide);
      conversation.update({ hideAfterZero: hide });
    }
  }

  setMute(key: string, mute: Mute | null): void {
    (this.#friends.get(key) ?? this.#groups.get(key) ?? this.#conferences.get(key))?.setMute(mute);
  }

  remove(publicKey: string): void {
    const conversation = this.#friends.get(publicKey);
    if (conversation === undefined) {
      return;
    }
    conversation.friend.delete();
    this.#friends.delete(publicKey);
    this.#store.forget(publicKey);
    this.#update({ contacts: this.#contacts() });
    this.#save();
  }

  join(invite: Invite, password = ""): void {
    const friend = this.#friends.get(invite.friend)?.friend;
    if (friend !== undefined) {
      const data = fromHex(invite.data);
      if (invite.kind === "conference") {
        this.#addConference(this.#tox.conferenceJoin(friend, data));
      } else {
        this.#addGroup(
          this.#tox.groupInviteAccept(friend, data, nameOr(this.snapshot().name), password)
        );
      }
      this.#update({ groups: this.#groupContacts() });
      this.#save();
    }
    this.declineInvite(invite);
  }

  declineInvite(invite: Invite): void {
    this.#setInvites(this.snapshot().invites.filter((i) => i.data !== invite.data));
  }

  createGroup(kind: "group" | "conference", name: string, privacy: "public" | "private"): void {
    if (kind === "conference") {
      const conference = this.#tox.conferenceNew();
      if (name !== "") {
        conference.setTitle(name);
      }
      this.#addConference(conference).connected();
    } else {
      this.#addGroup(
        this.#tox.groupNew(
          privacy === "public" ? "PUBLIC" : "PRIVATE",
          name,
          nameOr(this.snapshot().name)
        )
      );
    }
    this.#update({ groups: this.#groupContacts() });
    this.#save();
  }

  joinGroup(chatId: string, password: string): void {
    this.#addGroup(this.#tox.groupJoin(fromHex(chatId), nameOr(this.snapshot().name), password));
    this.#update({ groups: this.#groupContacts() });
    this.#save();
  }

  invite(chatId: string, friend: string): void {
    const to = this.#friends.get(friend)?.friend;
    if (to === undefined) {
      return;
    }
    const group = this.#groups.get(chatId);
    if (group !== undefined) {
      group.group.inviteFriend(to);
    } else {
      this.#conferences.get(chatId)?.conference.invite(to);
    }
  }

  setGroupName(chatId: string, name: string): void {
    this.#groups.get(chatId)?.setSelfName(name);
    this.#save();
  }

  setTopic(chatId: string, topic: string): void {
    const group = this.#groups.get(chatId);
    if (group !== undefined) {
      group.group.setTopic(topic);
      group.update({ topic });
    } else {
      const conference = this.#conferences.get(chatId);
      conference?.conference.setTitle(topic);
      conference?.titleChanged();
    }
    this.#save();
  }

  setTopicLock(chatId: string, locked: boolean): void {
    this.#changeGroup(chatId, (g) => g.setTopicLock(locked ? "ENABLED" : "DISABLED"));
  }

  setPrivacy(chatId: string, privacy: "public" | "private"): void {
    this.#changeGroup(chatId, (g) =>
      g.setPrivacyState(privacy === "public" ? "PUBLIC" : "PRIVATE")
    );
  }

  setPassword(chatId: string, password: string): void {
    this.#changeGroup(chatId, (g) => g.setPassword(password));
  }

  setPeerLimit(chatId: string, limit: number): void {
    this.#changeGroup(chatId, (g) => g.setPeerLimit(limit));
  }

  setRole(chatId: string, peer: string, role: Role): void {
    const group = this.#groups.get(chatId);
    group?.peer(peer)?.setRole(TOX_ROLES[role]);
    group?.rolesChanged();
  }

  kick(chatId: string, peer: string): void {
    this.#groups.get(chatId)?.peer(peer)?.kick();
  }

  setIgnored(chatId: string, peer: string, ignored: boolean): void {
    const group = this.#groups.get(chatId);
    if (group === undefined) {
      return;
    }
    const keys = this.#store.ignored(chatId).filter((k) => k !== peer);
    this.#store.setIgnored(chatId, ignored ? [...keys, peer] : keys);
    const found = group.summary.peers.find((p) => p.publicKey === peer);
    if (found !== undefined) {
      group.group.peer(found.number).setIgnore(ignored);
      group.peerChanged(found.number, { ignored });
    }
  }

  leave(chatId: string): void {
    const group = this.#groups.get(chatId);
    const conference = this.#conferences.get(chatId);
    if (group !== undefined) {
      group.group.leave();
      this.#groups.delete(chatId);
    } else if (conference !== undefined) {
      conference.conference.delete();
      this.#conferences.delete(chatId);
    } else {
      return;
    }
    this.#store.forget(chatId);
    this.#update({ groups: this.#groupContacts() });
    this.#save();
  }

  placeCall(publicKey: string, video: boolean): void {
    const friend = this.#friends.get(publicKey);
    if (friend !== undefined) {
      void this.#calls.place(publicKey, friend.friend, video);
    }
  }

  answerCall(video: boolean): void {
    const call = this.#calls.call;
    const friend = call === null ? undefined : this.#friends.get(call.key);
    if (friend !== undefined) {
      this.#platform.cancel(CALL_TAG);
      void this.#calls.answer(friend.friend, video);
    }
  }

  hangUp(): void {
    this.#calls.hangUp();
  }

  setMicrophone(on: boolean): void {
    this.#calls.setMicrophone(on);
  }

  setCamera(on: boolean): void {
    void this.#calls.setCamera(on);
  }

  switchCamera(): void {
    this.#calls.switchCamera();
  }

  #callsOf(tox: Tox): AVCalls {
    const calls = new AVCalls(
      tox,
      this.#platform.media,
      (key) => this.#friends.get(key)?.friend,
      (key, video) => {
        const friend = this.#friends.get(key);
        if (friend === undefined) {
          return false;
        }
        this.#platform.ring(CALL_TAG, title(friend.summary), video);
        return true;
      },
      (key, incoming, note) => {
        this.#platform.cancel(CALL_TAG);
        this.#friends.get(key)?.callEnded(incoming, note);
      }
    );
    calls.state.subscribe(() => {
      if (calls === this.#calls) {
        this.#update({ call: calls.call });
      }
    });
    return calls;
  }

  #changeGroup(chatId: string, change: (group: Group) => void): void {
    const group = this.#groups.get(chatId);
    if (group !== undefined) {
      change(group.group);
      group.settingsChanged();
      this.#save();
    }
  }

  #befriend(friend: Friend): void {
    const conversation = this.#addFriend(friend);
    const key = conversation.summary.publicKey;
    this.#setRequests(this.snapshot().requests.filter((r) => r.publicKey !== key));
    this.#update({ contacts: this.#contacts() });
    this.#save();
  }

  #addFriend(friend: Friend): FriendConversation {
    const conversation = new FriendConversation(
      friend,
      this.#store,
      this.#platform,
      this.#avatars.path(toHex(friend.publicKey)),
      () => this.#update({ contacts: this.#contacts() })
    );
    this.#friends.set(conversation.summary.publicKey, conversation);
    return conversation;
  }

  #addGroup(group: Group): GroupConversation {
    const conversation = new GroupConversation(group, this.#store, this.#platform, () => {
      this.#update({ groups: this.#groupContacts() });
    });
    this.#groups.set(conversation.summary.chatId, conversation);
    return conversation;
  }

  #addConference(conference: Conference): ConferenceConversation {
    const conversation = new ConferenceConversation(conference, this.#store, this.#platform, () => {
      this.#update({ groups: this.#groupContacts() });
    });
    this.#conferences.set(conversation.summary.chatId, conversation);
    return conversation;
  }

  #all(): (FriendConversation | GroupConversation | ConferenceConversation)[] {
    return [...this.#friends.values(), ...this.#groups.values(), ...this.#conferences.values()];
  }

  #contacts(): Contact[] {
    return Array.from(this.#friends.values(), (c) => c.summary).sort(
      (a, b) => compareLast(a, b) || title(a).localeCompare(title(b))
    );
  }

  #groupContacts(): GroupContact[] {
    return [...this.#groups.values(), ...this.#conferences.values()]
      .map((c) => c.summary)
      .sort((a, b) => compareLast(a, b) || a.name.localeCompare(b.name));
  }

  #setRequests(requests: readonly Request[]): void {
    this.#store.saveRequests(requests);
    this.#update({ requests });
  }

  #setInvites(invites: readonly Invite[]): void {
    this.#store.saveInvites(invites);
    this.#update({ invites });
  }

  #invited(invite: Invite): void {
    this.#setInvites([...this.snapshot().invites.filter((i) => i.data !== invite.data), invite]);
  }

  #start(settings: Settings): Tox {
    const profile = this.#store.profile;
    const tox = this.#open(
      {
        ...toxOptions(settings),
        experimentalGroupsPersistence: true,
        ...(profile === undefined ? {} : { savedata: { type: "TOX_SAVE", data: profile } }),
      },
      settings.nodes
    );
    void this.#run(tox);
    return tox;
  }

  async #run(tox: Tox): Promise<void> {
    for await (const event of tox.events()) {
      // Ignore events from a stale or disposed Tox instance.
      if (tox !== this.#tox || this.#disposed) {
        return;
      }
      this.#handle(event);
    }
  }

  #handle(event: ToxEvent): void {
    switch (event.type) {
      case "SELF_CONNECTION_STATUS":
        this.#update({ connection: event.connectionStatus });
        // Saved DHT nodes make the next start connect faster.
        this.#saveSoon();
        break;
      case "FRIEND_REQUEST": {
        const publicKey = toHex(event.publicKey);
        this.#setRequests([
          ...this.snapshot().requests.filter((r) => r.publicKey !== publicKey),
          { publicKey, message: decode(event.message), time: Date.now() },
        ]);
        break;
      }
      case "FRIEND_CONNECTION_STATUS": {
        const friend = this.#friend(event.friend);
        friend?.connected(event.connectionStatus);
        if (event.connectionStatus === "NONE") {
          this.#avatars.stop(toHex(event.friend.publicKey));
        } else if (friend !== undefined) {
          this.#avatars.send(this.#selfKey(), event.friend);
        }
        break;
      }
      case "FRIEND_NAME":
        this.#friend(event.friend)?.update({ name: decode(event.name) });
        this.#saveSoon();
        break;
      case "FRIEND_STATUS_MESSAGE":
        this.#friend(event.friend)?.update({ statusMessage: decode(event.message) });
        this.#saveSoon();
        break;
      case "FRIEND_STATUS":
        this.#friend(event.friend)?.update({ status: event.status });
        break;
      case "FRIEND_TYPING":
        this.#friend(event.friend)?.update({ typing: event.typing });
        break;
      case "FRIEND_MESSAGE":
        this.#friend(event.friend)?.received(decode(event.message), event.messageType === "ACTION");
        break;
      case "FRIEND_READ_RECEIPT":
        this.#friend(event.friend)?.receipt(event.messageId);
        break;
      case "FILE_RECV":
        if (event.kind === FileKind.DATA) {
          this.#friend(event.file.friend)?.fileOffered(
            event.file,
            Number(event.fileSize),
            decode(event.filename)
          );
        } else if (event.kind === FileKind.AVATAR) {
          this.#avatars.offered(event.file, Number(event.fileSize));
        } else {
          event.file.control("CANCEL");
        }
        break;
      case "FILE_RECV_CHUNK":
        if (this.#avatars.owns(event.file)) {
          this.#avatars.chunk(event.file, Number(event.position), event.data);
        } else {
          this.#friend(event.file.friend)?.fileChunk(
            event.file,
            Number(event.position),
            event.data
          );
        }
        break;
      case "FILE_CHUNK_REQUEST":
        if (this.#avatars.owns(event.file)) {
          this.#avatars.chunkRequest(event.file, Number(event.position), event.length);
        } else {
          this.#friend(event.file.friend)?.fileChunkRequest(
            event.file,
            Number(event.position),
            event.length
          );
        }
        break;
      case "FILE_RECV_CONTROL":
        if (this.#avatars.owns(event.file)) {
          if (event.control === "CANCEL") {
            this.#avatars.stop(toHex(event.file.friend.publicKey), event.file);
          }
        } else {
          this.#friend(event.file.friend)?.fileControl(event.file, event.control);
        }
        break;
      case "GROUP_INVITE":
        this.#invited({
          kind: "group",
          friend: toHex(event.friend.publicKey),
          groupName: decode(event.groupName),
          data: toHex(event.inviteData),
          time: Date.now(),
        });
        break;
      case "GROUP_SELF_JOIN":
        this.#group(event.group)?.joined();
        this.#saveSoon();
        break;
      case "GROUP_PEER_JOIN": {
        const group = this.#group(event.peer.group);
        group?.peerJoined(event.peer);
        // Toxcore doesn't keep the ignore list.
        const key = toHex(event.peer.publicKey);
        if (group !== undefined && this.#store.ignored(group.summary.chatId).includes(key)) {
          event.peer.setIgnore(true);
          group.peerChanged(event.peer.number, { ignored: true });
        }
        break;
      }
      case "GROUP_PEER_NAME":
        this.#group(event.peer.group)?.peerChanged(event.peer.number, { name: decode(event.name) });
        break;
      case "GROUP_PEER_STATUS":
        this.#group(event.peer.group)?.peerChanged(event.peer.number, { status: event.status });
        break;
      case "GROUP_PEER_EXIT":
        this.#group(event.peer.group)?.peerLeft(event.peer.number);
        break;
      case "GROUP_TOPIC":
        this.#group(event.peer.group)?.update({ topic: decode(event.topic) });
        this.#saveSoon();
        break;
      case "GROUP_PRIVACY_STATE":
      case "GROUP_TOPIC_LOCK":
      case "GROUP_PEER_LIMIT":
      case "GROUP_PASSWORD":
        this.#group(event.group)?.settingsChanged();
        this.#saveSoon();
        break;
      case "GROUP_MODERATION":
        this.#group(event.group)?.rolesChanged();
        this.#saveSoon();
        break;
      case "GROUP_MESSAGE":
      case "GROUP_PRIVATE_MESSAGE":
        this.#group(event.peer.group)?.received(
          event.peer,
          decode(event.message),
          event.messageType === "ACTION",
          event.type === "GROUP_PRIVATE_MESSAGE"
        );
        break;
      case "CONFERENCE_INVITE":
        this.#invited({
          kind: "conference",
          friend: toHex(event.friend.publicKey),
          groupName: "",
          data: toHex(event.cookie),
          time: Date.now(),
        });
        break;
      case "CONFERENCE_CONNECTED":
        this.#conference(event.conference)?.connected();
        this.#saveSoon();
        break;
      case "CONFERENCE_PEER_LIST_CHANGED":
        this.#conference(event.conference)?.peersChanged();
        break;
      case "CONFERENCE_PEER_NAME":
        this.#conference(event.peer.conference)?.peersChanged();
        break;
      case "CONFERENCE_TITLE":
        this.#conference(event.peer.conference)?.titleChanged();
        this.#saveSoon();
        break;
      case "CONFERENCE_MESSAGE":
        if (!event.peer.isOurs) {
          this.#conference(event.peer.conference)?.received(
            decode(event.peer.name),
            toHex(event.peer.publicKey),
            decode(event.message),
            event.messageType === "ACTION"
          );
        }
        break;
    }
  }

  #friend(friend: Friend): FriendConversation | undefined {
    return this.#friends.get(toHex(friend.publicKey));
  }

  #group(group: Group): GroupConversation | undefined {
    return this.#groups.get(toHex(group.chatId));
  }

  #conference(conference: Conference): ConferenceConversation | undefined {
    return this.#conferences.get(toHex(conference.id));
  }

  #update(change: Partial<SessionState>): void {
    this.#state.set({ ...this.snapshot(), ...change });
  }

  #save(): void {
    this.#store.saveProfile(this.#tox.savedata);
  }

  /** Save once the events that are in now are handled. */
  #saveSoon(): void {
    if (this.#saving) {
      return;
    }
    this.#saving = true;
    setTimeout(() => {
      this.#saving = false;
      if (!this.#disposed) {
        this.#save();
      }
    }, 0);
  }

  [Symbol.dispose](): void {
    this.#save();
    this.#disposed = true;
    this.#calls[Symbol.dispose]();
    for (const friend of this.#friends.values()) {
      friend.stop();
    }
    this.#tox[Symbol.dispose]();
  }
}
