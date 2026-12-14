import { GROUP_MAX_GROUP_NAME_LENGTH, ToxError } from "js-toxcore-c";
import {
  ScrollView,
  ScrollViewContent,
  Text,
  View,
  useKeyboardInset,
  useSafeAreaInsets,
} from "nitro-ui-renderer";
import { useState } from "react";

import { useAppNavigation, useSession } from "./context.ts";
import { useTheme } from "./theme.ts";
import { Button, Field, Toggle } from "./ui.tsx";

/** Group chat ID length in bytes. */
const CHAT_ID_SIZE = 32;

/** Create a group or conference or join a public group by chat ID. */
export function NewGroupScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardInset();
  const session = useSession();
  const navigation = useAppNavigation();
  const [name, setName] = useState("");
  const [isPrivate, setPrivate] = useState(true);
  const [conference, setConference] = useState(false);
  const [chatId, setChatId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const id = chatId.trim().replace(/^tox:/i, "");
  const validId = /^[0-9a-f]+$/i.test(id) && id.length === CHAT_ID_SIZE * 2;
  const attempt = (action: () => void) => {
    try {
      action();
      navigation.goBack();
    } catch (err) {
      if (!(err instanceof ToxError)) {
        throw err;
      }
      setError(`Tox said no: ${err.code}`);
    }
  };
  return (
    <ScrollView style={{ background: theme.canvas }} layout={{ flex: 1 }}>
      <ScrollViewContent
        layout={{
          padding: 16,
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + keyboard + 16,
          gap: 16,
        }}
      >
        <Text fontSize={20} fontWeight="semibold" color={theme.text}>
          Start a group
        </Text>
        <Field
          label="Name"
          limit={GROUP_MAX_GROUP_NAME_LENGTH}
          onChange={(text) => {
            setName(text);
            setError(undefined);
          }}
        />
        <Toggle
          title="Conference"
          detail="For friends whose apps have no groups."
          value={conference}
          onChange={setConference}
        />
        {!conference && (
          <Toggle
            title="Private group"
            detail={
              isPrivate ? "Friends join when you invite them." : "Anyone with its chat ID can join."
            }
            value={isPrivate}
            onChange={setPrivate}
          />
        )}
        <Button
          title="Start"
          onPress={() =>
            attempt(() =>
              session.createGroup(
                conference ? "conference" : "group",
                name.trim(),
                isPrivate ? "private" : "public"
              )
            )
          }
          disabled={!conference && name.trim() === ""}
        />
        <View style={{ background: theme.border }} layout={{ height: 1, marginVertical: 8 }} />
        <Text fontSize={20} fontWeight="semibold" color={theme.text}>
          Join a public group
        </Text>
        <Field
          label="Chat ID"
          placeholder="64 letters and digits"
          multiline
          onChange={(text) => {
            setChatId(text);
            setError(undefined);
          }}
        />
        <Field label="Password, if it has one" onChange={setPassword} />
        <Button
          title="Join"
          onPress={() => attempt(() => session.joinGroup(id, password))}
          disabled={!validId}
        />
        {error !== undefined && (
          <Text fontSize={15} color={theme.danger}>
            {error}
          </Text>
        )}
      </ScrollViewContent>
    </ScrollView>
  );
}
