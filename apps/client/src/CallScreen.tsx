import { Image, Text, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { useEffect, useState, useSyncExternalStore } from "react";

import { useSession, useSessionState } from "./context.ts";
import { outputs, setOutput, videos } from "./media.ts";
import { duration, title, type CallState } from "./session.ts";
import { useTap } from "./ui.tsx";

const OUTPUT_NAMES: Record<string, string> = {
  earpiece: "Phone",
  speaker: "Speaker",
  wired: "Headset",
  bluetooth: "Bluetooth",
};

/** A round button of the call screen. */
function CallButton({
  label,
  color,
  onPress,
}: {
  label: string;
  color: string;
  onPress: () => void;
}) {
  const tap = useTap(onPress);
  return (
    <View
      gestureRecognizers={tap}
      style={{ background: color, cornerRadius: 32 }}
      layout={{
        minWidth: 64,
        height: 64,
        paddingHorizontal: 14,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text fontSize={14} fontWeight="semibold" color="#ffffff" textAlign="center">
        {label}
      </Text>
    </View>
  );
}

/** Format call state or elapsed call duration. */
function phaseText(call: CallState, now: number): string {
  switch (call.phase) {
    case "ringing":
      return call.video ? "Incoming video call" : "Incoming call";
    case "calling":
      return "Calling…";
    case "connecting":
      return "Connecting…";
    case "active":
      return duration(Math.max(0, Math.floor((now - call.since) / 1000)));
    case "elsewhere":
      return "On another device";
  }
}

/** Full-screen overlay for an active or ringing call. */
export function CallScreen({ call }: { call: CallState }) {
  const session = useSession();
  const insets = useSafeAreaInsets();
  const contact = useSessionState().contacts.find((c) => c.publicKey === call.key);
  const { theirs, ours } = useSyncExternalStore(videos.subscribe, videos.snapshot);
  const [now, setNow] = useState(Date.now());
  const [output, setShownOutput] = useState(() => outputs().current);
  useEffect(() => {
    if (call.phase !== "active") {
      return undefined;
    }
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [call.phase]);
  const name = contact === undefined ? `${call.key.slice(0, 12)}…` : title(contact);
  const nextOutput = () => {
    const { current, all } = outputs();
    const next = all[(all.indexOf(current) + 1) % all.length];
    if (next !== undefined) {
      setOutput(next);
      setShownOutput(next);
    }
  };
  const ringing = call.phase === "ringing";
  return (
    <View
      style={{ background: "#101014" }}
      layout={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
    >
      {call.theirVideo && theirs !== null && (
        <Image
          image={theirs}
          resizeMode="contain"
          layout={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
        />
      )}
      <View
        layout={{
          flex: 1,
          paddingTop: insets.top + 48,
          paddingBottom: insets.bottom + 32,
          paddingHorizontal: 24,
          justifyContent: "space-between",
        }}
      >
        <View layout={{ alignItems: "center", gap: 8 }}>
          <Text fontSize={28} fontWeight="semibold" color="#ffffff" numberOfLines={1}>
            {name}
          </Text>
          <Text fontSize={17} color="#c7c7cc">
            {phaseText(call, now)}
          </Text>
        </View>
        {call.camera && ours !== null && (
          <Image
            image={ours}
            resizeMode="cover"
            style={{ cornerRadius: 12 }}
            layout={{ width: 120, height: 160, alignSelf: "flex-end" }}
          />
        )}
        {ringing ? (
          <View layout={{ flexDirection: "row", justifyContent: "space-around" }}>
            <CallButton label="Decline" color="#ff3b30" onPress={() => session.hangUp()} />
            {call.video && (
              <CallButton label="Video" color="#34c759" onPress={() => session.answerCall(true)} />
            )}
            <CallButton label="Answer" color="#34c759" onPress={() => session.answerCall(false)} />
          </View>
        ) : (
          <View layout={{ gap: 20 }}>
            {call.phase === "active" && (
              <View layout={{ flexDirection: "row", justifyContent: "space-around" }}>
                <CallButton
                  label={call.microphone ? "Mute" : "Unmute"}
                  color={call.microphone ? "#3a3a3c" : "#636366"}
                  onPress={() => session.setMicrophone(!call.microphone)}
                />
                <CallButton
                  label={call.camera ? "Camera off" : "Camera"}
                  color={call.camera ? "#636366" : "#3a3a3c"}
                  onPress={() => session.setCamera(!call.camera)}
                />
                {call.camera && (
                  <CallButton label="Flip" color="#3a3a3c" onPress={() => session.switchCamera()} />
                )}
                <CallButton
                  label={OUTPUT_NAMES[output] ?? output}
                  color="#3a3a3c"
                  onPress={nextOutput}
                />
              </View>
            )}
            <View layout={{ alignItems: "center" }}>
              <CallButton label="Hang up" color="#ff3b30" onPress={() => session.hangUp()} />
            </View>
          </View>
        )}
      </View>
    </View>
  );
}
