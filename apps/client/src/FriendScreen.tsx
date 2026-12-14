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
import { MuteSection, MuteSheet } from "./Mute.tsx";
import { presenceName } from "./format.ts";
import { title } from "./session.ts";
import { useTheme } from "./theme.ts";
import { Avatar, Button, Dot, Field, SelectableText, Toggle, presenceColor } from "./ui.tsx";

export function FriendScreen({ route }: ScreenProps<"Friend">) {
  const { publicKey } = route.params;
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardInset();
  const session = useSession();
  const navigation = useAppNavigation();
  const contact = useSessionState().contacts.find((c) => c.publicKey === publicKey);
  const [confirming, setConfirming] = useState(false);
  const [nickname, setNickname] = useState(contact?.nickname ?? "");
  const [muting, setMuting] = useState(false);
  const name = contact === undefined ? "" : title(contact);
  useLayoutEffect(() => {
    navigation.setOptions({ title: name });
  }, [navigation, name]);
  useEffect(() => {
    if (contact === undefined) {
      navigation.popToTop();
    }
  }, [navigation, contact]);
  if (contact === undefined) {
    return null;
  }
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
            <Avatar name={name} publicKey={publicKey} size={88} picture={contact.avatar} />
            <Text fontSize={22} fontWeight="semibold" color={theme.text}>
              {name}
            </Text>
            {contact.nickname !== "" && contact.name !== "" && (
              <Text fontSize={15} color={theme.secondary}>
                {contact.name}
              </Text>
            )}
            <View layout={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Dot color={presenceColor(theme, contact.connection, contact.status)} size={8} />
              <Text fontSize={15} color={theme.secondary}>
                {presenceName(contact.connection, contact.status)}
              </Text>
            </View>
            {contact.statusMessage !== "" && (
              <Text fontSize={15} color={theme.text} textAlign="center">
                {contact.statusMessage}
              </Text>
            )}
          </View>
          <Field
            label="Nickname"
            defaultValue={contact.nickname}
            placeholder={contact.name || "Your name for them"}
            limit={MAX_NAME_LENGTH}
            onChange={setNickname}
          />
          <Button
            title="Save"
            onPress={() => session.setNickname(publicKey, nickname)}
            disabled={nickname === contact.nickname}
          />
          <Toggle
            title="Hide after a zero byte"
            detail={'Shows the rest of a message as "\\0[12 bytes]"'}
            value={contact.hideAfterZero}
            onChange={(hide) => session.setHideAfterZero(publicKey, hide)}
          />
          <MuteSection
            mute={contact.mute}
            group={false}
            ask={() => setMuting(true)}
            onChange={(mute) => session.setMute(publicKey, mute)}
          />
          <View layout={{ gap: 6 }}>
            <Text fontSize={13} fontWeight="semibold" color={theme.secondary}>
              Public key
            </Text>
            <SelectableText text={publicKey} />
            <Button title="Copy" kind="plain" onPress={() => device.copy(publicKey)} />
          </View>
          <Button
            title={confirming ? "Remove them and the chat" : "Remove friend"}
            kind="danger"
            onPress={() => (confirming ? session.remove(publicKey) : setConfirming(true))}
          />
        </ScrollViewContent>
      </ScrollView>
      {muting && (
        <MuteSheet
          name={name}
          group={false}
          close={() => setMuting(false)}
          onMute={(mute) => session.setMute(publicKey, mute)}
        />
      )}
    </View>
  );
}
