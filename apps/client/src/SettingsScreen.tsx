import {
  ScrollView,
  ScrollViewContent,
  Text,
  View,
  useKeyboardInset,
  useSafeAreaInsets,
} from "nitro-ui-renderer";
import { useState } from "react";

import { useSession, useSessionState } from "./context.ts";
import { fileSize } from "./format.ts";
import { useTheme } from "./theme.ts";
import type { Node } from "./node.ts";
import type { Proxy } from "./store.ts";
import { Button, Field, Row, SectionTitle, Toggle } from "./ui.tsx";

/**
 * List of auto-accept file size limits in bytes. Use 0 to prompt for every file.
 */
const ACCEPT_SIZES = [0, 1_000_000, 10_000_000, 100_000_000];

/** Parse nodes written as `host port key`, one a line. Returns the nodes and how many lines didn't parse. */
export function parseNodes(text: string): { nodes: Node[]; bad: number } {
  const nodes: Node[] = [];
  let bad = 0;
  for (const line of text.split("\n")) {
    const words = line.trim().split(/\s+/);
    if (words.length === 1 && words[0] === "") {
      continue;
    }
    const [host, port, key] = words;
    const number = Number(port);
    if (
      words.length !== 3 ||
      host === undefined ||
      !Number.isInteger(number) ||
      number < 1 ||
      number > 65535 ||
      !/^[0-9a-f]{64}$/i.test(key ?? "")
    ) {
      bad++;
      continue;
    }
    nodes.push({ host, port: number, tcpPorts: [number], publicKey: key!.toUpperCase() });
  }
  return { nodes, bad };
}

const PROXY_TYPES: readonly (Proxy["type"] | null)[] = [null, "SOCKS5", "HTTP"];

export function SettingsScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardInset();
  const session = useSession();
  const { settings } = useSessionState();
  const [proxyType, setProxyType] = useState(settings.proxy?.type ?? null);
  const [host, setHost] = useState(settings.proxy?.host ?? "");
  const [port, setPort] = useState(String(settings.proxy?.port ?? 1080));
  const [nodesText, setNodesText] = useState(
    settings.nodes.map((n) => `${n.host} ${n.port} ${n.publicKey}`).join("\n")
  );
  const parsed = parseNodes(nodesText);
  const proxyPort = Number(port);
  const proxy: Proxy | null =
    proxyType === null ? null : { type: proxyType, host: host.trim(), port: proxyPort };
  const proxyValid =
    proxy === null ||
    (proxy.host !== "" && Number.isInteger(proxyPort) && proxyPort > 0 && proxyPort < 65536);
  return (
    <ScrollView style={{ background: theme.canvas }} layout={{ flex: 1 }}>
      <ScrollViewContent
        layout={{ paddingTop: insets.top, paddingBottom: insets.bottom + keyboard + 16 }}
      >
        <SectionTitle>Notifications</SectionTitle>
        <View
          style={{ background: theme.card }}
          layout={{ paddingHorizontal: 16, paddingVertical: 4 }}
        >
          <Toggle
            title="Stay connected"
            detail="Messages keep arriving while JS Tox is closed. It shows a notification while it does."
            value={settings.stayConnected}
            onChange={(stayConnected) => session.setSettings({ ...settings, stayConnected })}
          />
        </View>
        <SectionTitle>Files</SectionTitle>
        <View
          style={{ background: theme.card }}
          layout={{ paddingHorizontal: 16, paddingVertical: 4 }}
        >
          <Row
            title="Accept files without asking"
            detail={
              settings.acceptFiles === 0
                ? "Never: ask for every file. Tap to change."
                : `Up to ${fileSize(settings.acceptFiles)}. Tap to change.`
            }
            onPress={() => {
              const next =
                ACCEPT_SIZES[
                  (ACCEPT_SIZES.indexOf(settings.acceptFiles) + 1) % ACCEPT_SIZES.length
                ]!;
              session.setSettings({ ...settings, acceptFiles: next });
            }}
          />
        </View>
        <SectionTitle>Network</SectionTitle>
        <View
          style={{ background: theme.card }}
          layout={{ paddingHorizontal: 16, paddingVertical: 4 }}
        >
          <Text fontSize={13} color={theme.secondary} layout={{ paddingTop: 8 }}>
            Changes reconnect to the Tox network.
          </Text>
          <Toggle
            title="UDP"
            detail="Faster. Off: all traffic goes through TCP relays."
            value={settings.udp}
            onChange={(udp) => session.setSettings({ ...settings, udp })}
          />
          <Toggle
            title="IPv6"
            detail="Also connect over IPv6."
            value={settings.ipv6}
            onChange={(ipv6) => session.setSettings({ ...settings, ipv6 })}
          />
          <Toggle
            title="Local discovery"
            detail="Find Tox users on the same network directly."
            value={settings.localDiscovery}
            onChange={(localDiscovery) => session.setSettings({ ...settings, localDiscovery })}
          />
        </View>
        <SectionTitle>Proxy</SectionTitle>
        <View
          style={{ background: theme.card }}
          layout={{ paddingHorizontal: 16, paddingVertical: 8, gap: 10 }}
        >
          <Row
            title={proxyType === null ? "No proxy" : proxyType}
            detail="Tap to change. All traffic goes through it, over TCP."
            onPress={() =>
              setProxyType(PROXY_TYPES[(PROXY_TYPES.indexOf(proxyType) + 1) % PROXY_TYPES.length]!)
            }
          />
          {proxyType !== null && (
            <>
              <Field label="Host" defaultValue={host} onChange={setHost} />
              <Field label="Port" defaultValue={port} onChange={setPort} />
            </>
          )}
          <Button
            title="Save"
            kind="plain"
            onPress={() =>
              session.setSettings({
                ...settings,
                proxy,
                // Disable UDP when using a proxy.
                udp: proxy === null ? settings.udp : false,
              })
            }
            disabled={!proxyValid || JSON.stringify(proxy) === JSON.stringify(settings.proxy)}
          />
        </View>
        <SectionTitle>Own bootstrap nodes</SectionTitle>
        <View
          style={{ background: theme.card }}
          layout={{ paddingHorizontal: 16, paddingVertical: 8, gap: 10 }}
        >
          <Field
            label="host port DHT-key, one a line"
            defaultValue={nodesText}
            multiline
            onChange={setNodesText}
          />
          {parsed.bad > 0 && (
            <Text fontSize={13} color={theme.danger}>
              {`${parsed.bad} of ${parsed.bad + parsed.nodes.length} lines aren't host, port and key.`}
            </Text>
          )}
          <Button
            title="Save"
            kind="plain"
            onPress={() => session.setSettings({ ...settings, nodes: parsed.nodes })}
            disabled={
              parsed.bad > 0 || JSON.stringify(parsed.nodes) === JSON.stringify(settings.nodes)
            }
          />
        </View>
      </ScrollViewContent>
    </ScrollView>
  );
}
