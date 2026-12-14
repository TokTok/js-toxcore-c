import { MAX_NAME_LENGTH } from "js-toxcore-c";
import {
  ScrollView,
  ScrollViewContent,
  Text,
  View,
  useKeyboardInset,
  useSafeAreaInsets,
} from "nitro-ui-renderer";
import { useEffect, useLayoutEffect, useState } from "react";

import { useAppNavigation, useSession, useSessionState, type ScreenProps } from "./context.ts";
import { device } from "./device.ts";
import { statusName } from "./format.ts";
import { MuteSection, MuteSheet } from "./Mute.tsx";
import { groupTitle, title, type GroupContact, type Peer, type Role } from "./session.ts";
import { useTheme } from "./theme.ts";
import {
  Avatar,
  Button,
  Dot,
  Field,
  Sheet,
  SelectableText,
  Toggle,
  presenceColor,
  useTap,
  type SheetItem,
} from "./ui.tsx";

const ROLE_NAMES: Record<Role, string> = {
  founder: "Founder",
  moderator: "Moderator",
  user: "",
  observer: "Can only read",
};

/** Return assignable roles for a peer based on both roles. */
function roleChoices(mine: Role, theirs: Role): [string, Role][] {
  if (mine === "founder" && theirs !== "founder") {
    return [
      ["Make moderator", "moderator" as const],
      ["Make user", "user" as const],
      ["Only let them read", "observer" as const],
    ].filter(([, role]) => role !== theirs) as [string, Role][];
  }
  if (mine === "moderator" && (theirs === "user" || theirs === "observer")) {
    return theirs === "user" ? [["Only let them read", "observer"]] : [["Let them write", "user"]];
  }
  return [];
}

/** Whether we can kick a peer. */
function canKick(mine: Role, theirs: Role): boolean {
  return (
    (mine === "founder" && theirs !== "founder") ||
    (mine === "moderator" && (theirs === "user" || theirs === "observer"))
  );
}

/** Whether we can change the topic or title. */
function canSetTopic(group: GroupContact): boolean {
  if (group.kind === "conference") {
    return true;
  }
  return (
    group.selfRole !== "observer" &&
    (!group.topicLock || group.selfRole === "founder" || group.selfRole === "moderator")
  );
}

function PeerRow({ peer, onPress }: { peer: Peer; onPress: () => void }) {
  const theme = useTheme();
  const tap = useTap(onPress);
  const role = ROLE_NAMES[peer.role];
  return (
    <View
      gestureRecognizers={tap}
      layout={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 }}
    >
      <Avatar name={peer.name || "?"} publicKey={peer.publicKey} size={32} />
      <View layout={{ flex: 1 }}>
        <Text fontSize={16} color={peer.ignored ? theme.secondary : theme.text} numberOfLines={1}>
          {peer.name || `${peer.publicKey.slice(0, 8)}…`}
        </Text>
        {(role !== "" || peer.ignored) && (
          <Text fontSize={13} color={theme.secondary}>
            {[role, peer.ignored ? "Ignored" : ""].filter((s) => s !== "").join(" · ")}
          </Text>
        )}
      </View>
      <Dot color={presenceColor(theme, "UDP", peer.status)} size={8} />
      <Text fontSize={13} color={theme.secondary} layout={{ flexShrink: 0 }}>
        {statusName(peer.status)}
      </Text>
    </View>
  );
}

type Overlay =
  { type: "mute" } | { type: "invite" } | { type: "peer"; peer: Peer } | { type: "leave" };

export function GroupInfoScreen({ route }: ScreenProps<"GroupInfo">) {
  const { chatId } = route.params;
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardInset();
  const session = useSession();
  const navigation = useAppNavigation();
  const state = useSessionState();
  const group = state.groups.find((g) => g.chatId === chatId);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [selfName, setSelfName] = useState(group?.selfName ?? "");
  const [topic, setTopic] = useState(group?.topic ?? "");
  const [password, setPassword] = useState(group?.password ?? "");
  const [limit, setLimit] = useState(String(group?.peerLimit ?? 0));
  const name = group === undefined ? "" : groupTitle(group);
  useLayoutEffect(() => {
    navigation.setOptions({ title: name });
  }, [navigation, name]);
  useEffect(() => {
    if (group === undefined) {
      navigation.popToTop();
    }
  }, [navigation, group]);
  if (group === undefined) {
    return null;
  }
  const conference = group.kind === "conference";
  const founder = group.selfRole === "founder";
  const kind = conference
    ? "Conference"
    : group.privacy === "private"
      ? "Private group"
      : "Public group";
  const close = () => setOverlay(null);

  const peerItems = (peer: Peer): SheetItem[] => {
    const items: SheetItem[] = [];
    if (!conference) {
      items.push({
        title: "Message privately",
        onPress: () => {
          const chat = session.groupChat(chatId);
          chat?.setDraft({ ...group.draft, to: { key: peer.publicKey, name: peer.name } });
          navigation.goBack();
        },
      });
      for (const [label, role] of roleChoices(group.selfRole, peer.role)) {
        items.push({ title: label, onPress: () => session.setRole(chatId, peer.publicKey, role) });
      }
      items.push({
        title: peer.ignored ? "Show their messages" : "Ignore",
        onPress: () => session.setIgnored(chatId, peer.publicKey, !peer.ignored),
      });
      if (canKick(group.selfRole, peer.role)) {
        items.push({
          title: "Remove from the group",
          danger: true,
          onPress: () => session.kick(chatId, peer.publicKey),
        });
      }
    }
    items.push({ title: "Copy their public key", onPress: () => device.copy(peer.publicKey) });
    return items;
  };

  return (
    <View layout={{ flex: 1 }}>
      <ScrollView style={{ background: theme.canvas }} layout={{ flex: 1 }}>
        <ScrollViewContent
          layout={{
            padding: 16,
            paddingTop: insets.top + 16,
            paddingBottom: insets.bottom + keyboard + 16,
            gap: 20,
          }}
        >
          <View layout={{ alignItems: "center", gap: 8 }}>
            <Avatar name={name} publicKey={chatId} size={88} group />
            <Text fontSize={22} fontWeight="semibold" color={theme.text}>
              {name}
            </Text>
            <Text fontSize={15} color={theme.secondary}>
              {`${kind} · ${group.joined ? `${group.peers.length + 1} here` : "Connecting…"}`}
            </Text>
          </View>
          {canSetTopic(group) ? (
            <>
              <Field
                label={conference ? "Title" : "Topic"}
                defaultValue={conference ? group.name : group.topic}
                onChange={setTopic}
                multiline={!conference}
              />
              <Button
                title={conference ? "Set the title" : "Set the topic"}
                onPress={() => session.setTopic(chatId, topic)}
                disabled={topic === (conference ? group.name : group.topic)}
              />
            </>
          ) : (
            group.topic !== "" && (
              <View layout={{ gap: 6 }}>
                <Text fontSize={13} fontWeight="semibold" color={theme.secondary}>
                  Topic
                </Text>
                <Text fontSize={16} color={theme.text}>
                  {group.topic}
                </Text>
                {group.topicLock && (
                  <Text fontSize={13} color={theme.secondary}>
                    Only moderators can change it.
                  </Text>
                )}
              </View>
            )
          )}
          {!conference && group.joined && (
            <>
              <Field
                label="Your name here"
                defaultValue={group.selfName}
                limit={MAX_NAME_LENGTH}
                onChange={setSelfName}
              />
              <Button
                title="Save"
                onPress={() => session.setGroupName(chatId, selfName)}
                disabled={selfName === group.selfName || selfName === ""}
              />
            </>
          )}
          <MuteSection
            mute={group.mute}
            group
            ask={() => setOverlay({ type: "mute" })}
            onChange={(mute) => session.setMute(chatId, mute)}
          />
          {(conference || group.privacy === "private" || founder) && state.contacts.length > 0 && (
            <Button
              title="Invite friends"
              kind="plain"
              onPress={() => setOverlay({ type: "invite" })}
            />
          )}
          <View layout={{ gap: 6 }}>
            <Text fontSize={13} fontWeight="semibold" color={theme.secondary}>
              {`People · ${group.peers.length + 1}`}
            </Text>
            {group.peers.map((peer) => (
              <PeerRow
                key={peer.publicKey}
                peer={peer}
                onPress={() => setOverlay({ type: "peer", peer })}
              />
            ))}
            {group.peers.length === 0 && (
              <Text fontSize={15} color={theme.secondary}>
                Nobody else is here: messages can't go out yet.
              </Text>
            )}
          </View>
          {!conference && founder && (
            <View layout={{ gap: 12 }}>
              <Text fontSize={13} fontWeight="semibold" color={theme.secondary}>
                Founder
              </Text>
              <Toggle
                title="Private group"
                detail={
                  group.privacy === "private"
                    ? "Only invited friends can join."
                    : "Anyone with its chat ID can join."
                }
                value={group.privacy === "private"}
                onChange={(on) => session.setPrivacy(chatId, on ? "private" : "public")}
              />
              <Toggle
                title="Lock the topic"
                detail="Only moderators can change it."
                value={group.topicLock}
                onChange={(on) => session.setTopicLock(chatId, on)}
              />
              <Field
                label="Password: empty for none"
                defaultValue={group.password}
                onChange={setPassword}
              />
              <Button
                title="Set the password"
                kind="plain"
                onPress={() => session.setPassword(chatId, password)}
                disabled={password === group.password}
              />
              <Field
                label="Most people at once: 0 for no limit"
                defaultValue={String(group.peerLimit)}
                onChange={setLimit}
              />
              <Button
                title="Set the limit"
                kind="plain"
                onPress={() => session.setPeerLimit(chatId, Number(limit))}
                disabled={!/^\d+$/.test(limit) || Number(limit) === group.peerLimit}
              />
            </View>
          )}
          {!conference && (
            <View layout={{ gap: 6 }}>
              <Text fontSize={13} fontWeight="semibold" color={theme.secondary}>
                Chat ID
              </Text>
              <SelectableText text={chatId} />
              <Button title="Copy" kind="plain" onPress={() => device.copy(chatId)} />
              {group.privacy === "public" && (
                <Text fontSize={13} color={theme.secondary}>
                  Anyone can join with this.
                </Text>
              )}
            </View>
          )}
          <Button
            title={conference ? "Leave the conference" : "Leave the group"}
            kind="danger"
            onPress={() => setOverlay({ type: "leave" })}
          />
        </ScrollViewContent>
      </ScrollView>
      {overlay?.type === "mute" && (
        <MuteSheet
          name={name}
          group
          close={close}
          onMute={(mute) => session.setMute(chatId, mute)}
        />
      )}
      {overlay?.type === "invite" && (
        <Sheet
          title="Invite"
          items={state.contacts.map((contact) => ({
            title: title(contact),
            onPress: () => session.invite(chatId, contact.publicKey),
          }))}
          close={close}
        />
      )}
      {overlay?.type === "peer" && (
        <Sheet
          title={overlay.peer.name || overlay.peer.publicKey}
          items={peerItems(overlay.peer)}
          close={close}
        />
      )}
      {overlay?.type === "leave" && (
        <Sheet
          title={`Leave ${name}? The chat goes from this device too.`}
          items={[{ title: "Leave", danger: true, onPress: () => session.leave(chatId) }]}
          close={close}
        />
      )}
    </View>
  );
}
