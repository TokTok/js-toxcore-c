import { FriendAddError, MAX_FRIEND_REQUEST_LENGTH, type FriendAddErrorCode } from "js-toxcore-c";
import {
  ScrollView,
  ScrollViewContent,
  Text,
  useKeyboardInset,
  useSafeAreaInsets,
} from "nitro-ui-renderer";
import { useState } from "react";

import { useAppNavigation, useSession, useSessionState } from "./context.ts";
import { useTheme } from "./theme.ts";
import { parseToxId } from "./toxId.ts";
import { Button, Field } from "./ui.tsx";

const errors: Record<FriendAddErrorCode, string> = {
  NULL: "That's not a Tox ID.",
  TOO_LONG: "The message is too long.",
  NO_MESSAGE: "Write a message to go with the request.",
  OWN_KEY: "That's your own Tox ID.",
  ALREADY_SENT: "You've already added them.",
  BAD_CHECKSUM: "That Tox ID has a typo in it.",
  SET_NEW_NOSPAM: "You've already added them.",
  MALLOC: "Out of memory.",
};

export function AddFriendScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardInset();
  const session = useSession();
  const navigation = useAppNavigation();
  const { name } = useSessionState();
  const [id, setId] = useState("");
  const [message, setMessage] = useState(
    name === "" ? "Hi! Let's chat on Tox." : `Hi, it's ${name}. Let's chat on Tox.`
  );
  const [error, setError] = useState<string>();
  const address = parseToxId(id);
  const add = () => {
    if (address === undefined) {
      return;
    }
    try {
      session.addFriend(address, message);
      navigation.goBack();
    } catch (err) {
      if (!(err instanceof FriendAddError)) {
        throw err;
      }
      setError(errors[err.code]);
    }
  };
  return (
    <ScrollView style={{ background: theme.canvas }} layout={{ flex: 1 }}>
      <ScrollViewContent
        layout={{
          padding: 16,
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + keyboard + 16,
          gap: 20,
        }}
      >
        <Field
          label="Their Tox ID"
          placeholder="76 letters and digits"
          multiline
          onChange={(text) => {
            setId(text);
            setError(undefined);
          }}
        />
        <Field
          label="Message"
          defaultValue={message}
          limit={MAX_FRIEND_REQUEST_LENGTH}
          multiline
          onChange={(text) => {
            setMessage(text);
            setError(undefined);
          }}
        />
        {error !== undefined && (
          <Text fontSize={15} color={theme.danger}>
            {error}
          </Text>
        )}
        <Button
          title="Send friend request"
          onPress={add}
          disabled={address === undefined || message.trim() === ""}
        />
      </ScrollViewContent>
    </ScrollView>
  );
}
