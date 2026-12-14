import { PairingLink } from "js-toxcore-c/sync";
import {
  ScrollView,
  ScrollViewContent,
  Text,
  useKeyboardInset,
  useSafeAreaInsets,
} from "nitro-ui-renderer";
import { useState } from "react";

import { useProfiles } from "./context.ts";
import { useTheme } from "./theme.ts";
import { Button, Field } from "./ui.tsx";

/** Add a profile linked to an account that runs on another device. */
export function LinkScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardInset();
  const profiles = useProfiles();
  const [text, setText] = useState("");
  const link = PairingLink.parse(text);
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
        <Text fontSize={15} color={theme.secondary}>
          This device becomes one more device of an account that runs on another device, its home.
          The home makes a pairing link for each new device.
        </Text>
        <Field label="Pairing link" placeholder="tox:…?pair=…" multiline onChange={setText} />
        {text.trim() !== "" && link === null && (
          <Text fontSize={15} color={theme.danger}>
            That's not a pairing link.
          </Text>
        )}
        <Button
          title="Link"
          onPress={() => link !== null && profiles.link(link)}
          disabled={link === null}
        />
      </ScrollViewContent>
    </ScrollView>
  );
}
