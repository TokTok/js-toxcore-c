import { createStackNavigator, NavigationContainer } from "nitro-ui-navigation";
import { useRef, useSyncExternalStore, type ElementRef } from "react";

import { AddFriendScreen } from "./AddFriendScreen.tsx";
import { CallScreen } from "./CallScreen.tsx";
import { ChatScreen, GroupScreen } from "./ChatScreen.tsx";
import { ContactsScreen } from "./ContactsScreen.tsx";
import { ProfilesContext, SessionContext, useSessionState, type Routes } from "./context.ts";
import { ForwardScreen } from "./ForwardScreen.tsx";
import { FriendScreen } from "./FriendScreen.tsx";
import { GroupInfoScreen } from "./GroupInfoScreen.tsx";
import { LinkScreen } from "./LinkScreen.tsx";
import { NewGroupScreen } from "./NewGroupScreen.tsx";
import { ProfileScreen } from "./ProfileScreen.tsx";
import type { Profiles } from "./profiles.ts";
import type { Source } from "./session.ts";
import { SettingsScreen } from "./SettingsScreen.tsx";

const Stack = createStackNavigator<Routes>();

/** The call of the profile on screen, over everything else. */
function CallOverlay() {
  const { call } = useSessionState();
  return call === null || call.phase === "elsewhere" ? null : <CallScreen call={call} />;
}

/** Interface for external actions that open the app. */
export interface Opener {
  /** Show the chat of a notification tag, for a tapped notification. */
  openChat(tag: string): void;
  /** Prompt for a target chat to send shared content. */
  share(texts: readonly string[], files: readonly Source[]): void;
  /** Answer or reject a profile call from a notification. */
  answer(profile: string, answer: boolean): void;
}

/** Root app component for the active profile. `onReady` receives the external opener. */
export function App({
  profiles,
  onReady,
}: {
  profiles: Profiles;
  onReady?: (opener: Opener) => void;
}) {
  const { active } = useSyncExternalStore(profiles.subscribe, profiles.snapshot);
  const session = profiles.session(active);
  const navigation = useRef<ElementRef<typeof NavigationContainer>>(null);
  /** The chat to show once another profile is on screen. */
  const pending = useRef<string | undefined>(undefined);
  const ready = useRef(false);
  const show = (key: string) => {
    const { contacts, groups } = profiles.session(profiles.snapshot().active).snapshot();
    const chat = contacts.some((c) => c.publicKey === key)
      ? { name: "Chat", params: { publicKey: key } }
      : groups.some((g) => g.chatId === key)
        ? { name: "Group", params: { chatId: key } }
        : undefined;
    if (chat !== undefined) {
      navigation.current?.reset({ index: 1, routes: [{ name: "Contacts" }, chat] });
    }
  };
  const openChat = (tag: string) => {
    const at = tag.indexOf("/");
    const id = tag.slice(0, at);
    if (id === profiles.snapshot().active) {
      show(tag.slice(at + 1));
    } else {
      pending.current = tag.slice(at + 1);
      profiles.activate(id);
    }
  };
  const share = (texts: readonly string[], files: readonly Source[]) => {
    navigation.current?.reset({
      index: 1,
      routes: [{ name: "Contacts" }, { name: "Forward", params: { texts, files } }],
    });
  };
  const answer = (profile: string, yes: boolean) => {
    if (yes) {
      profiles.activate(profile);
      profiles.session(profile).answerCall(false);
    } else {
      profiles.session(profile).hangUp();
    }
  };
  const started = () => {
    if (!ready.current) {
      ready.current = true;
      onReady?.({ openChat, share, answer });
    }
    if (pending.current !== undefined) {
      show(pending.current);
      pending.current = undefined;
    }
  };
  return (
    <ProfilesContext.Provider value={profiles}>
      <SessionContext.Provider value={session}>
        <NavigationContainer key={active} ref={navigation} onReady={started}>
          <Stack.Navigator initialRouteName="Contacts">
            <Stack.Screen
              name="Contacts"
              component={ContactsScreen}
              options={{ title: "JS Tox" }}
            />
            <Stack.Screen name="Chat" component={ChatScreen} />
            <Stack.Screen name="Friend" component={FriendScreen} />
            <Stack.Screen name="Group" component={GroupScreen} />
            <Stack.Screen
              name="GroupInfo"
              component={GroupInfoScreen}
              options={{ title: "Group" }}
            />
            <Stack.Screen name="Profile" component={ProfileScreen} options={{ title: "Profile" }} />
            <Stack.Screen
              name="Settings"
              component={SettingsScreen}
              options={{ title: "Settings" }}
            />
            <Stack.Screen name="Forward" component={ForwardScreen} options={{ title: "Send to" }} />
            <Stack.Screen
              name="NewGroup"
              component={NewGroupScreen}
              options={{ title: "Groups" }}
            />
            <Stack.Screen
              name="Link"
              component={LinkScreen}
              options={{ title: "Link to a home" }}
            />
            <Stack.Screen
              name="AddFriend"
              component={AddFriendScreen}
              options={{
                title: "Add a friend",
                presentation: "modal",
                sheetInitialDetentIndex: "last",
              }}
            />
          </Stack.Navigator>
        </NavigationContainer>
        <CallOverlay />
      </SessionContext.Provider>
    </ProfilesContext.Provider>
  );
}
