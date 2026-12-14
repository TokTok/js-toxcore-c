import { ScrollView, ScrollViewContent, Text, View, useSafeAreaInsets } from "nitro-ui-renderer";

import { useAppNavigation, useSession, useSessionState, type ScreenProps } from "./context.ts";
import { groupTitle, title, type Chat } from "./session.ts";
import { useTheme } from "./theme.ts";
import { Avatar, useTap } from "./ui.tsx";

function Target({
  name,
  keyHex,
  group,
  detail,
  onPress,
}: {
  name: string;
  keyHex: string;
  group: boolean;
  detail: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  const tap = useTap(onPress);
  return (
    <View
      gestureRecognizers={tap}
      layout={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 }}
    >
      <Avatar name={name} publicKey={keyHex} size={40} group={group} />
      <View layout={{ flex: 1, gap: 2 }}>
        <Text fontSize={16} color={theme.text} numberOfLines={1}>
          {name}
        </Text>
        {detail !== "" && (
          <Text fontSize={13} color={theme.secondary} numberOfLines={1}>
            {detail}
          </Text>
        )}
      </View>
    </View>
  );
}

/**
 * Pick a chat for messages and files from another chat, or from another app.
 * Files only go to friends.
 */
export function ForwardScreen({ route }: ScreenProps<"Forward">) {
  const { texts, files } = route.params;
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const session = useSession();
  const navigation = useAppNavigation();
  const state = useSessionState();
  const send = (chat: Chat | undefined, open: () => void) => {
    if (chat === undefined) {
      return;
    }
    for (const text of texts) {
      chat.send(text);
    }
    if (chat.files && files.length > 0) {
      chat.sendFiles(files);
    }
    open();
  };
  const filesOnly = texts.length === 0;
  const what = [
    texts.length === 1 ? "1 message" : texts.length > 1 ? `${texts.length} messages` : "",
    files.length === 1 ? "1 file" : files.length > 1 ? `${files.length} files` : "",
  ]
    .filter((s) => s !== "")
    .join(" and ");
  return (
    <ScrollView style={{ background: theme.canvas }} layout={{ flex: 1 }}>
      <ScrollViewContent
        layout={{
          padding: 16,
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 16,
          gap: 4,
        }}
      >
        <Text fontSize={15} color={theme.secondary} layout={{ paddingBottom: 8 }}>
          {`Send ${what || "nothing"} to:`}
        </Text>
        {state.contacts.map((contact) => (
          <Target
            key={contact.publicKey}
            name={title(contact)}
            keyHex={contact.publicKey}
            group={false}
            detail=""
            onPress={() =>
              send(session.chat(contact.publicKey), () =>
                navigation.replace("Chat", { publicKey: contact.publicKey })
              )
            }
          />
        ))}
        {!filesOnly &&
          state.groups.map((group) => (
            <Target
              key={group.chatId}
              name={groupTitle(group)}
              keyHex={group.chatId}
              group
              detail={files.length > 0 ? "Only the messages: files go to friends" : ""}
              onPress={() =>
                send(session.groupChat(group.chatId), () =>
                  navigation.replace("Group", { chatId: group.chatId })
                )
              }
            />
          ))}
      </ScrollViewContent>
    </ScrollView>
  );
}
