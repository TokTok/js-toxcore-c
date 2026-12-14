import type { Connection, UserStatus } from "js-toxcore-c";
import {
  Image,
  TapGestureRecognizer,
  Text,
  TextInput,
  View,
  useSafeAreaInsets,
  type TextInputEdit,
} from "nitro-ui-renderer";
import { ImageFactory, ImageLoader } from "nitro-ui-renderer/hybrids";
import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";

import { encodeQr, qrPixels } from "./qr.ts";
import { byteLength } from "./text.ts";
import { avatarColor, useTheme, type Theme } from "./theme.ts";

/**
 * Return a stable tap gesture invoking the latest `onTap` callback across renders.
 */
export function useTap(onTap: () => void): TapGestureRecognizer[] {
  const latest = useRef(onTap);
  useLayoutEffect(() => {
    latest.current = onTap;
  });
  return useMemo(() => {
    const gesture = new TapGestureRecognizer();
    gesture.onTap = () => latest.current();
    return [gesture];
  }, []);
}

export type ButtonKind = "filled" | "plain" | "danger";

export function Button({
  title,
  onPress,
  kind = "filled",
  disabled = false,
}: {
  title: string;
  onPress: () => void;
  kind?: ButtonKind;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const gestures = useTap(onPress);
  const filled = kind === "filled";
  const color = filled ? theme.onAccent : kind === "danger" ? theme.danger : theme.accent;
  return (
    <View
      gestureRecognizers={disabled ? undefined : gestures}
      style={{
        background: filled ? (disabled ? theme.offline : theme.accent) : undefined,
        cornerRadius: 10,
      }}
      layout={{ paddingHorizontal: 16, paddingVertical: 10 }}
    >
      <Text
        fontSize={16}
        fontWeight="semibold"
        textAlign="center"
        color={!filled && disabled ? theme.offline : color}
      >
        {title}
      </Text>
    </View>
  );
}

/** Render a circular avatar picture or name initial or a rounded square for groups. */
export function Avatar({
  name,
  publicKey,
  size = 44,
  group = false,
  picture,
}: {
  name: string;
  publicKey: string;
  size?: number;
  group?: boolean;
  /** The path of the avatar image. */
  picture?: string | undefined;
}) {
  const loader = useMemo(
    () =>
      picture === undefined
        ? undefined
        : new ImageLoader(() => ImageFactory.loadFromFileAsync(picture)),
    [picture]
  );
  if (loader !== undefined) {
    return (
      <Image
        image={loader}
        resizeMode="cover"
        style={{ cornerRadius: group ? size * 0.3 : size / 2 }}
        layout={{ width: size, height: size }}
      />
    );
  }
  const letter = Array.from(name.trim())[0]?.toUpperCase() ?? "?";
  return (
    <View
      style={{ background: avatarColor(publicKey), cornerRadius: group ? size * 0.3 : size / 2 }}
      layout={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}
    >
      <Text fontSize={size * 0.45} fontWeight="semibold" color="#ffffff">
        {letter}
      </Text>
    </View>
  );
}

/** The colour that says whether someone is online, and how. */
export function presenceColor(theme: Theme, connection: Connection, status: UserStatus): string {
  if (connection === "NONE") {
    return theme.offline;
  }
  return status === "AWAY" ? theme.away : status === "BUSY" ? theme.busy : theme.online;
}

export function Dot({ color, size = 10 }: { color: string; size?: number }) {
  return (
    <View
      style={{ background: color, cornerRadius: size / 2 }}
      layout={{ width: size, height: size }}
    />
  );
}

/** A setting that is on or off. */
export function Toggle({
  title,
  detail,
  value,
  onChange,
}: {
  title: string;
  detail: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  const theme = useTheme();
  const tap = useTap(() => onChange(!value));
  return (
    <View
      gestureRecognizers={tap}
      layout={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 }}
    >
      <View layout={{ flex: 1, gap: 2 }}>
        <Text fontSize={16} color={theme.text}>
          {title}
        </Text>
        <Text fontSize={13} color={theme.secondary}>
          {detail}
        </Text>
      </View>
      <View
        style={{ background: value ? theme.online : theme.border, cornerRadius: 14 }}
        layout={{
          width: 48,
          height: 28,
          padding: 3,
          flexShrink: 0,
          alignItems: value ? "flex-end" : "flex-start",
        }}
      >
        <View
          style={{ background: "#ffffff", cornerRadius: 11 }}
          layout={{ width: 22, height: 22 }}
        />
      </View>
    </View>
  );
}

/** A small rounded label, like a count of unread messages. */
export function Badge({ text, color }: { text: string; color: string }) {
  return (
    <View
      style={{ background: color, cornerRadius: 10 }}
      layout={{ paddingHorizontal: 7, paddingVertical: 1, minWidth: 20, alignItems: "center" }}
    >
      <Text fontSize={13} fontWeight="semibold" color="#ffffff">
        {text}
      </Text>
    </View>
  );
}

/** A heading over a group of rows. */
export function SectionTitle({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <Text
      fontSize={13}
      fontWeight="semibold"
      color={theme.secondary}
      layout={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 }}
    >
      {children.toUpperCase()}
    </Text>
  );
}

/** Render a labelled text field limited to `limit` bytes. */
export function Field({
  label,
  defaultValue,
  placeholder,
  limit,
  multiline = false,
  onChange,
}: {
  label: string;
  defaultValue?: string;
  placeholder?: string;
  limit?: number;
  multiline?: boolean;
  onChange: (text: string) => void;
}) {
  const theme = useTheme();
  const fits = (edit: TextInputEdit) =>
    limit === undefined || byteLength(edit.proposedText) <= limit ? edit.proposedText : edit.text;
  return (
    <View layout={{ gap: 6 }}>
      <Text fontSize={13} fontWeight="semibold" color={theme.secondary}>
        {label}
      </Text>
      <TextInput
        multiline={multiline}
        defaultValue={defaultValue}
        placeholder={placeholder}
        onBeforeTextChange={fits}
        onTextChanged={(change) => onChange(change.text)}
        style={{ background: theme.field, cornerRadius: 10 }}
        layout={{ paddingHorizontal: 12, paddingVertical: 10, height: multiline ? 96 : 44 }}
      />
    </View>
  );
}

/** Text to select and copy, like a Tox ID. */
export function SelectableText({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <TextInput
      key={text}
      multiline
      defaultValue={text}
      onBeforeTextChange={(edit) => edit.text}
      style={{ background: theme.field, cornerRadius: 10 }}
      layout={{ paddingHorizontal: 12, paddingVertical: 10, height: 96 }}
    />
  );
}

/** A choice in a sheet. */
export interface SheetItem {
  readonly title: string;
  readonly onPress: () => void;
  readonly danger?: boolean;
}

function SheetRow({ item, close }: { item: SheetItem; close: () => void }) {
  const theme = useTheme();
  const tap = useTap(() => {
    close();
    item.onPress();
  });
  return (
    <Text
      gestureRecognizers={tap}
      fontSize={17}
      color={item.danger === true ? theme.danger : theme.text}
      layout={{ paddingHorizontal: 20, paddingVertical: 14 }}
    >
      {item.title}
    </Text>
  );
}

/**
 * A card of choices over the bottom of the screen. Tapping a choice or the
 * dimmed rest of the screen closes it. `children` go above the choices.
 */
export function Sheet({
  items,
  close,
  title,
  children,
}: {
  items: readonly SheetItem[];
  close: () => void;
  title?: string;
  children?: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const outside = useTap(close);
  return (
    <View layout={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
      <View gestureRecognizers={outside} style={{ background: "#00000066" }} layout={{ flex: 1 }} />
      <View
        style={{ background: theme.card, cornerRadius: 16 }}
        layout={{ paddingTop: 8, paddingBottom: insets.bottom + 8 }}
      >
        {title !== undefined && (
          <Text
            fontSize={14}
            fontWeight="semibold"
            color={theme.secondary}
            numberOfLines={2}
            layout={{ paddingHorizontal: 20, paddingVertical: 10 }}
          >
            {title}
          </Text>
        )}
        {children}
        {items.map((item) => (
          <SheetRow key={item.title} item={item} close={close} />
        ))}
      </View>
    </View>
  );
}

/** Render a navigable row with a title and optional subtitle. */
export function Row({
  title,
  detail,
  onPress,
  danger = false,
}: {
  title: string;
  detail?: string;
  onPress: () => void;
  danger?: boolean;
}) {
  const theme = useTheme();
  const tap = useTap(onPress);
  return (
    <View gestureRecognizers={tap} layout={{ paddingVertical: 10, gap: 2 }}>
      <Text fontSize={16} color={danger ? theme.danger : theme.text}>
        {title}
      </Text>
      {detail !== undefined && detail !== "" && (
        <Text fontSize={13} color={theme.secondary}>
          {detail}
        </Text>
      )}
    </View>
  );
}

/** A QR code of a text, `size` points wide. */
export function QrImage({ text, size }: { text: string; size: number }) {
  const image = useMemo(() => {
    const { width, pixels } = qrPixels(encodeQr(text), 4);
    return ImageFactory.loadFromRawPixelData({
      buffer: pixels.buffer as ArrayBuffer,
      width,
      height: width,
      pixelFormat: "RGBA",
    });
  }, [text]);
  return <Image image={image} resizeMode="contain" layout={{ width: size, height: size }} />;
}
