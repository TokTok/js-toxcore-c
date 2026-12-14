import { ToxError } from "js-toxcore-c";
import {
  List,
  ListDataSource,
  Text,
  View,
  useSafeAreaInsets,
  type ListItem,
  type ListRenderers,
} from "nitro-ui-renderer";
import { useLayoutEffect, useState } from "react";

import { useAppNavigation, useSession, useSessionState } from "./context.ts";
import { connectionName, shortTime, statusName } from "./format.ts";
import { muted } from "./store.ts";
import {
  groupTitle,
  preview as messageText,
  title,
  type Contact,
  type GroupContact,
  type Invite,
  type Message,
  type Request,
  type SessionState,
  type Summary,
} from "./session.ts";
import { useTheme } from "./theme.ts";
import { Avatar, Badge, Button, Dot, Field, SectionTitle, presenceColor, useTap } from "./ui.tsx";

type Rows = {
  me: SessionState;
  section: { title: string };
  request: Request;
  invite: Invite;
  group: GroupContact;
  contact: Contact;
  empty: Record<string, never>;
};

function MeRow({ state }: { state: SessionState }) {
  const theme = useTheme();
  const navigation = useAppNavigation();
  const tap = useTap(() => navigation.push("Profile"));
  return (
    <View layout={{ padding: 16, gap: 12 }}>
      <View
        gestureRecognizers={tap}
        style={{ background: theme.card, cornerRadius: 12 }}
        layout={{ flexDirection: "row", alignItems: "center", padding: 12, gap: 12 }}
      >
        <Avatar
          name={state.name || "?"}
          publicKey={state.address}
          size={52}
          picture={state.avatar}
        />
        <View layout={{ flex: 1, gap: 2 }}>
          <Text fontSize={19} fontWeight="semibold" color={theme.text} numberOfLines={1}>
            {state.name || "Set your name"}
          </Text>
          <View layout={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Dot color={presenceColor(theme, state.connection, state.status)} size={8} />
            <Text fontSize={14} color={theme.secondary}>
              {state.connection === "NONE" || state.status === "NONE"
                ? connectionName(state.connection)
                : `${statusName(state.status)} · ${connectionName(state.connection)}`}
            </Text>
          </View>
        </View>
        <Text fontSize={15} color={theme.accent} layout={{ flexShrink: 0 }}>
          Profile
        </Text>
      </View>
      <View layout={{ flexDirection: "row", gap: 8 }}>
        <View layout={{ flex: 1 }}>
          <Button title="Add a friend" onPress={() => navigation.push("AddFriend")} />
        </View>
        <View layout={{ flex: 1 }}>
          <Button title="Groups" kind="plain" onPress={() => navigation.push("NewGroup")} />
        </View>
        <Button title="Settings" kind="plain" onPress={() => navigation.push("Settings")} />
      </View>
    </View>
  );
}

function RequestRow({ request }: { request: Request }) {
  const theme = useTheme();
  const session = useSession();
  return (
    <View
      style={{ background: theme.card }}
      layout={{ paddingHorizontal: 16, paddingVertical: 12, gap: 10 }}
    >
      <View layout={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Avatar name={request.publicKey} publicKey={request.publicKey} />
        <View layout={{ flex: 1, gap: 2 }}>
          <Text fontSize={13} color={theme.secondary} numberOfLines={1}>
            {`${request.publicKey.slice(0, 16)}…`}
          </Text>
          <Text fontSize={16} color={theme.text}>
            {request.message}
          </Text>
        </View>
      </View>
      <View layout={{ flexDirection: "row", gap: 8, justifyContent: "flex-end" }}>
        <Button title="Decline" kind="plain" onPress={() => session.decline(request.publicKey)} />
        <Button title="Accept" onPress={() => session.accept(request.publicKey)} />
      </View>
    </View>
  );
}

function messagePreview(last: Message, hideAfterZero = false): string {
  const from = last.outgoing ? "You: " : last.author !== undefined ? `${last.author}: ` : "";
  return from + messageText(last, hideAfterZero);
}

/**
 * Return the chat subtitle: prefer draft text over the newest message or
 * `otherwise`.
 */
function summaryLine(summary: Summary, otherwise: string, hideAfterZero = false): string {
  if (summary.draft.text.trim() !== "") {
    return `Draft: ${summary.draft.text.trim()}`;
  }
  return summary.last === undefined ? otherwise : messagePreview(summary.last, hideAfterZero);
}

function preview(contact: Contact): string {
  return contact.typing
    ? "typing…"
    : summaryLine(contact, contact.statusMessage, contact.hideAfterZero);
}

/** A mark after the name of a muted chat. */
function muteMark(summary: Summary): string {
  return muted(summary.mute, Date.now()) ? " 🔕" : "";
}

function InviteRow({ invite }: { invite: Invite }) {
  const theme = useTheme();
  const session = useSession();
  const friend = useSessionState().contacts.find((c) => c.publicKey === invite.friend);
  const [error, setError] = useState<string>();
  const [password, setPassword] = useState("");
  const conference = invite.kind === "conference";
  const join = () => {
    try {
      session.join(invite, password);
    } catch (err) {
      if (!(err instanceof ToxError)) {
        throw err;
      }
      setError(`Couldn't join: ${err.code}`);
    }
  };
  return (
    <View
      style={{ background: theme.card }}
      layout={{ paddingHorizontal: 16, paddingVertical: 12, gap: 10 }}
    >
      <View layout={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Avatar name={invite.groupName || "?"} publicKey={invite.data} group />
        <View layout={{ flex: 1, gap: 2 }}>
          <Text fontSize={16} fontWeight="semibold" color={theme.text} numberOfLines={1}>
            {invite.groupName || (conference ? "A conference" : "A group")}
          </Text>
          <Text fontSize={14} color={theme.secondary} numberOfLines={1}>
            {`From ${friend === undefined ? "a friend" : title(friend)}`}
          </Text>
        </View>
      </View>
      {!conference && <Field label="Password, if it has one" onChange={setPassword} />}
      {error !== undefined && (
        <Text fontSize={14} color={theme.danger}>
          {error}
        </Text>
      )}
      <View layout={{ flexDirection: "row", gap: 8, justifyContent: "flex-end" }}>
        <Button title="Decline" kind="plain" onPress={() => session.declineInvite(invite)} />
        <Button title="Join" onPress={join} />
      </View>
    </View>
  );
}

function GroupRow({ group }: { group: GroupContact }) {
  const theme = useTheme();
  const navigation = useAppNavigation();
  const tap = useTap(() => navigation.push("Group", { chatId: group.chatId }));
  return (
    <View
      gestureRecognizers={tap}
      style={{ background: theme.card }}
      layout={{
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 16,
        paddingVertical: 10,
        gap: 12,
      }}
    >
      <Avatar name={groupTitle(group)} publicKey={group.chatId} group />
      <View layout={{ flex: 1, gap: 3 }}>
        <View layout={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text
            fontSize={16}
            fontWeight="semibold"
            color={theme.text}
            numberOfLines={1}
            layout={{ flex: 1 }}
          >
            {groupTitle(group) + muteMark(group)}
          </Text>
          {group.last !== undefined && (
            <Text fontSize={13} color={theme.secondary} layout={{ flexShrink: 0 }}>
              {shortTime(group.last.time)}
            </Text>
          )}
        </View>
        <View layout={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text fontSize={14} color={theme.secondary} numberOfLines={1} layout={{ flex: 1 }}>
            {summaryLine(group, group.topic)}
          </Text>
          {group.unread > 0 && <Badge text={String(group.unread)} color={theme.accent} />}
        </View>
      </View>
    </View>
  );
}

function ContactRow({ contact }: { contact: Contact }) {
  const theme = useTheme();
  const navigation = useAppNavigation();
  const tap = useTap(() => navigation.push("Chat", { publicKey: contact.publicKey }));
  return (
    <View
      gestureRecognizers={tap}
      style={{ background: theme.card }}
      layout={{
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 16,
        paddingVertical: 10,
        gap: 12,
      }}
    >
      <Avatar name={title(contact)} publicKey={contact.publicKey} picture={contact.avatar} />
      <View layout={{ flex: 1, gap: 3 }}>
        <View layout={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Dot color={presenceColor(theme, contact.connection, contact.status)} size={8} />
          <Text
            fontSize={16}
            fontWeight="semibold"
            color={theme.text}
            numberOfLines={1}
            layout={{ flex: 1 }}
          >
            {title(contact) + muteMark(contact)}
          </Text>
          {contact.last !== undefined && (
            <Text fontSize={13} color={theme.secondary} layout={{ flexShrink: 0 }}>
              {shortTime(contact.last.time)}
            </Text>
          )}
        </View>
        <View layout={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text
            fontSize={14}
            color={contact.typing ? theme.accent : theme.secondary}
            numberOfLines={1}
            layout={{ flex: 1 }}
          >
            {preview(contact)}
          </Text>
          {contact.unread > 0 && <Badge text={String(contact.unread)} color={theme.accent} />}
        </View>
      </View>
    </View>
  );
}

function EmptyRow() {
  const theme = useTheme();
  return (
    <Text
      fontSize={15}
      color={theme.secondary}
      layout={{ paddingHorizontal: 32, paddingVertical: 24 }}
    >
      No friends yet. Add a friend by their Tox ID, or give them yours from your profile.
    </Text>
  );
}

const renderers: ListRenderers<Rows> = {
  me: ({ item }) => <MeRow state={item.data} />,
  section: ({ item }) => <SectionTitle>{item.data.title}</SectionTitle>,
  request: ({ item }) => <RequestRow request={item.data} />,
  invite: ({ item }) => <InviteRow invite={item.data} />,
  group: ({ item }) => <GroupRow group={item.data} />,
  contact: ({ item }) => <ContactRow contact={item.data} />,
  empty: () => <EmptyRow />,
};

function rows(state: SessionState): ListItem<Rows>[] {
  const items: ListItem<Rows>[] = [{ key: "me", type: "me", data: state }];
  if (state.requests.length > 0) {
    items.push({ key: "requests", type: "section", data: { title: "Friend requests" } });
    for (const request of state.requests) {
      items.push({ key: request.publicKey, type: "request", data: request });
    }
  }
  if (state.invites.length > 0) {
    items.push({ key: "invites", type: "section", data: { title: "Invites" } });
    for (const invite of state.invites) {
      items.push({ key: invite.data, type: "invite", data: invite });
    }
  }
  if (state.groups.length > 0) {
    items.push({ key: "groups", type: "section", data: { title: "Groups" } });
    for (const group of state.groups) {
      items.push({ key: group.chatId, type: "group", data: group });
    }
  }
  if (state.contacts.length > 0) {
    items.push({ key: "friends", type: "section", data: { title: "Friends" } });
    for (const contact of state.contacts) {
      items.push({ key: contact.publicKey, type: "contact", data: contact });
    }
  } else {
    items.push({ key: "empty", type: "empty", data: {} });
  }
  return items;
}

export function ContactsScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const state = useSessionState();
  const [source] = useState(
    () =>
      new ListDataSource<Rows>({
        isContentEqualByType: {
          me: (a, b) =>
            a.data.name === b.data.name &&
            a.data.connection === b.data.connection &&
            a.data.status === b.data.status,
          section: (a, b) => a.data.title === b.data.title,
          request: (a, b) => a.data === b.data,
          invite: (a, b) => a.data === b.data,
          group: (a, b) => a.data === b.data,
          contact: (a, b) => a.data === b.data,
          empty: () => true,
        },
      })
  );
  useLayoutEffect(() => {
    source.replaceData(rows(state), true);
  }, [source, state]);
  return (
    <List
      dataSource={source}
      renderers={renderers}
      contentPadding={{ top: insets.top, bottom: insets.bottom + 16 }}
      style={{ background: theme.canvas }}
      layout={{ flex: 1 }}
    />
  );
}
