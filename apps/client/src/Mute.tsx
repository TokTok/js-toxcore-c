import { Text, View } from "nitro-ui-renderer";
import { useState } from "react";

import { clock, sameDay, shortTime } from "./format.ts";
import { muted, type Mute } from "./store.ts";
import { useTheme } from "./theme.ts";
import { Sheet, Toggle, type SheetItem } from "./ui.tsx";

const HOUR = 3_600_000;

/** Mute durations in ms. Null mutes until the user unmutes. */
const CHOICES: readonly [string, number | null][] = [
  ["For 1 hour", HOUR],
  ["For 8 hours", 8 * HOUR],
  ["For 1 week", 7 * 24 * HOUR],
  ["Always", null],
];

/** A short text for an active mute, like "Muted until 18:30". */
export function mutedText(mute: Mute): string {
  const until = mute.until;
  if (until === null) {
    return "Muted";
  }
  return `Muted until ${sameDay(until, Date.now()) ? clock(until) : `${shortTime(until)}, ${clock(until)}`}`;
}

/**
 * Render chat notification settings. Muting calls `ask` to open a `MuteSheet`
 * overlay.
 */
export function MuteSection({
  mute,
  group,
  ask,
  onChange,
}: {
  mute: Mute | null;
  group: boolean;
  ask: () => void;
  onChange: (mute: Mute | null) => void;
}) {
  const theme = useTheme();
  const active = muted(mute, Date.now()) ? mute : null;
  return (
    <View>
      <Text fontSize={13} fontWeight="semibold" color={theme.secondary}>
        Notifications
      </Text>
      <Toggle
        title="Mute"
        detail={active === null ? "Every message notifies" : mutedText(active)}
        value={active !== null}
        onChange={(on) => (on ? ask() : onChange(null))}
      />
      {group && active !== null && (
        <Toggle
          title="Still notify me when I'm mentioned"
          detail="And of messages for me alone"
          value={active.mentions}
          onChange={(on) => onChange({ ...active, mentions: on })}
        />
      )}
    </View>
  );
}

/** Ask how long to mute a chat for. In a group, mentions can still notify, which is on by default. */
export function MuteSheet({
  name,
  group,
  close,
  onMute,
}: {
  name: string;
  group: boolean;
  close: () => void;
  onMute: (mute: Mute) => void;
}) {
  const [mentions, setMentions] = useState(true);
  const items: SheetItem[] = CHOICES.map(([label, ms]) => ({
    title: label,
    onPress: () =>
      onMute({ until: ms === null ? null : Date.now() + ms, mentions: group && mentions }),
  }));
  return (
    <Sheet title={`Mute ${name}`} items={items} close={close}>
      {group && (
        <View layout={{ paddingHorizontal: 20 }}>
          <Toggle
            title="Still notify me when I'm mentioned"
            detail="And of messages for me alone"
            value={mentions}
            onChange={setMentions}
          />
        </View>
      )}
    </Sheet>
  );
}
