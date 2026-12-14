import {
  MAX_NAME_LENGTH,
  MAX_STATUS_MESSAGE_LENGTH,
  ToxError,
  type UserStatus,
} from "js-toxcore-c";
import { isDataEncrypted, passDecrypt, passEncrypt } from "js-toxcore-c/encryptsave";
import {
  ScrollView,
  ScrollViewContent,
  Text,
  View,
  useKeyboardInset,
  useSafeAreaInsets,
} from "nitro-ui-renderer";
import { useState, useSyncExternalStore } from "react";

import { useAppNavigation, useProfiles, useSession, useSessionState } from "./context.ts";
import { connectionName, statusName } from "./format.ts";
import type { Linked } from "./session.ts";
import { useTheme } from "./theme.ts";
import { device } from "./device.ts";
import { pickAvatar } from "./picture.ts";
import { Avatar, Button, Field, QrImage, SelectableText, Sheet, useTap } from "./ui.tsx";

function linkState(linked: Linked): string {
  if (linked.code !== null) {
    return "Waiting for the home to take this device";
  }
  return linked.connected ? "In sync with the home" : "The home is offline";
}

/** Render a row for a local profile. */
function ProfileRow({ id, active }: { id: string; active: boolean }) {
  const theme = useTheme();
  const profiles = useProfiles();
  const session = profiles.session(id);
  const state = useSyncExternalStore(session.subscribe, session.snapshot);
  const tap = useTap(() => profiles.activate(id));
  return (
    <View
      gestureRecognizers={tap}
      style={{ background: theme.card, cornerRadius: 12 }}
      layout={{ flexDirection: "row", alignItems: "center", padding: 12, gap: 12 }}
    >
      <Avatar name={state.name || "?"} publicKey={state.address} size={36} />
      <View layout={{ flex: 1, gap: 2 }}>
        <Text fontSize={16} color={theme.text} numberOfLines={1}>
          {state.name || "No name"}
        </Text>
        <Text fontSize={13} color={theme.secondary}>
          {state.linked === null ? "On this device" : "Linked"}
        </Text>
      </View>
      {active && (
        <Text fontSize={15} color={theme.accent}>
          Shown
        </Text>
      )}
    </View>
  );
}

const statuses: readonly UserStatus[] = ["NONE", "AWAY", "BUSY"];

export function ProfileScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardInset();
  const session = useSession();
  const state = useSessionState();
  const profiles = useProfiles();
  const { ids, active } = useSyncExternalStore(profiles.subscribe, profiles.snapshot);
  const navigation = useAppNavigation();
  const [name, setName] = useState(state.name);
  const [statusMessage, setStatusMessage] = useState(state.statusMessage);
  const [showQr, setShowQr] = useState(false);
  const [password, setPassword] = useState("");
  const [importing, setImporting] = useState<Uint8Array | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [note, setNote] = useState<string>();
  const changed = name !== state.name || statusMessage !== state.statusMessage;
  const save = () => {
    if (name !== state.name) {
      session.setName(name);
    }
    if (statusMessage !== state.statusMessage) {
      session.setStatusMessage(statusMessage);
    }
  };
  const exportFile = () => {
    const data = session.savedata();
    if (data === null) {
      return;
    }
    const file = password === "" ? data : passEncrypt(data, password);
    const name = `${(state.name || "profile").replace(/[^\w.-]+/g, "_")}.tox`;
    const path = `${device.filesDir}/export/${name}`;
    const handle = device.openWrite(path);
    device.write(handle, 0, file.slice().buffer as ArrayBuffer);
    device.close(handle);
    setNote(`Saved in Downloads as ${device.saveToDownloads(path, name)}`);
    device.remove(path);
  };
  const openImport = (data: Uint8Array) => {
    try {
      profiles.create(isDataEncrypted(data) ? passDecrypt(data, password) : data);
      setImporting(null);
    } catch (e) {
      if (!(e instanceof ToxError)) {
        throw e;
      }
      setNote("The password is wrong.");
    }
  };
  const importFile = () => {
    void device.pickFiles().then(([file]) => {
      if (file === undefined) {
        return;
      }
      const handle = device.openRead(file.uri);
      const data = new Uint8Array(device.read(handle, 0, file.size));
      device.close(handle);
      if (isDataEncrypted(data)) {
        setImporting(data);
      } else {
        openImport(data);
      }
    });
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
            <Avatar
              name={state.name || "?"}
              publicKey={state.address}
              size={88}
              picture={state.avatar}
            />
            <View layout={{ flexDirection: "row", gap: 8 }}>
              <Button
                title={state.avatar === undefined ? "Add a picture" : "Change picture"}
                kind="plain"
                onPress={() => {
                  void pickAvatar().then((png) => {
                    if (png !== null) {
                      session.setAvatar(png);
                    }
                  });
                }}
              />
              {state.avatar !== undefined && (
                <Button title="Remove" kind="plain" onPress={() => session.setAvatar(null)} />
              )}
            </View>
            <Text fontSize={15} color={theme.secondary}>
              {state.linked === null ? connectionName(state.connection) : linkState(state.linked)}
            </Text>
          </View>
          <View layout={{ flexDirection: "row", gap: 8 }}>
            {statuses.map((status) => (
              <View key={status} layout={{ flex: 1 }}>
                <Button
                  title={statusName(status)}
                  kind={status === state.status ? "filled" : "plain"}
                  onPress={() => session.setStatus(status)}
                />
              </View>
            ))}
          </View>
          <Field
            label="Name"
            defaultValue={state.name}
            placeholder="What friends see"
            limit={MAX_NAME_LENGTH}
            onChange={setName}
          />
          <Field
            label="Status message"
            defaultValue={state.statusMessage}
            placeholder="What you're up to"
            limit={MAX_STATUS_MESSAGE_LENGTH}
            onChange={setStatusMessage}
          />
          <Button title="Save" onPress={save} disabled={!changed} />
          <View layout={{ gap: 6 }}>
            <Text fontSize={13} fontWeight="semibold" color={theme.secondary}>
              Tox ID
            </Text>
            <SelectableText text={state.address} />
            <Text fontSize={13} color={theme.secondary}>
              Friends add you with this. It's safe to share.
            </Text>
            {showQr && (
              <View layout={{ alignItems: "center", paddingVertical: 8 }}>
                <QrImage text={`tox:${state.address}`} size={260} />
              </View>
            )}
            <View layout={{ flexDirection: "row", gap: 8 }}>
              <View layout={{ flex: 1 }}>
                <Button
                  title={showQr ? "Hide QR" : "QR code"}
                  kind="plain"
                  onPress={() => setShowQr(!showQr)}
                />
              </View>
              <View layout={{ flex: 1 }}>
                <Button title="Copy" kind="plain" onPress={() => device.copy(state.address)} />
              </View>
              <View layout={{ flex: 1 }}>
                <Button
                  title="Share"
                  kind="plain"
                  onPress={() => device.share(`tox:${state.address}`)}
                />
              </View>
            </View>
          </View>
          {state.linked !== null && state.linked.devices.length > 0 && (
            <View layout={{ gap: 6 }}>
              <Text fontSize={13} fontWeight="semibold" color={theme.secondary}>
                Your devices
              </Text>
              {state.linked.devices.map((d) => (
                <View
                  key={d.key}
                  layout={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    paddingVertical: 4,
                  }}
                >
                  <Text fontSize={16} color={theme.text} numberOfLines={1} layout={{ flex: 1 }}>
                    {d.name || `Device ${d.key.slice(0, 8)}`}
                  </Text>
                  <Text fontSize={13} color={theme.secondary} layout={{ flexShrink: 0 }}>
                    {[
                      d.self ? "This device" : d.home ? "Home" : "",
                      d.online === null ? "" : d.online ? "Online" : "Offline",
                    ]
                      .filter((t) => t !== "")
                      .join(" · ")}
                  </Text>
                </View>
              ))}
            </View>
          )}
          <View layout={{ gap: 8 }}>
            <Text fontSize={13} fontWeight="semibold" color={theme.secondary}>
              Profiles
            </Text>
            {ids.map((id) => (
              <ProfileRow key={id} id={id} active={id === active} />
            ))}
            <Button title="New profile" kind="plain" onPress={() => profiles.create()} />
            <Button title="Import a .tox file" kind="plain" onPress={importFile} />
            <Button title="Link to a home" kind="plain" onPress={() => navigation.push("Link")} />
          </View>
          {importing !== null && (
            <View layout={{ gap: 8 }}>
              <Field
                label="The file is encrypted: it opens with its password."
                onChange={setPassword}
              />
              <Button title="Open" onPress={() => openImport(importing)} />
            </View>
          )}
          {state.linked === null && (
            <View layout={{ gap: 8 }}>
              <Text fontSize={13} fontWeight="semibold" color={theme.secondary}>
                This profile
              </Text>
              <Field
                label="Password (optional)"
                placeholder="Anyone with the file can be you: a password encrypts it."
                onChange={setPassword}
              />
              <Button title="Export as .tox" kind="plain" onPress={exportFile} />
            </View>
          )}
          {note !== undefined && (
            <Text fontSize={15} color={theme.secondary}>
              {note}
            </Text>
          )}
          {ids.length > 1 && (
            <Button title="Delete this profile" kind="danger" onPress={() => setDeleting(true)} />
          )}
        </ScrollViewContent>
      </ScrollView>
      {deleting && (
        <Sheet
          title={
            state.linked === null
              ? "Its friends can't reach this Tox ID again. Its chats go too."
              : "It loses access to this account and its chats."
          }
          items={[{ title: "Delete", danger: true, onPress: () => profiles.remove(active) }]}
          close={() => setDeleting(false)}
        />
      )}
    </View>
  );
}
