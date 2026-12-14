import type { Connection, UserStatus } from "js-toxcore-c";

/** Format a message time: the time of day for today, else the date. */
export function shortTime(time: number, now: number = Date.now()): string {
  const date = new Date(time);
  if (date.toDateString() === new Date(now).toDateString()) {
    return date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  }
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

const connectionNames: Record<Connection, string> = {
  NONE: "Offline",
  TCP: "Online (TCP)",
  UDP: "Online (UDP)",
};

export function connectionName(connection: Connection): string {
  return connectionNames[connection];
}

const statusNames: Record<UserStatus, string> = {
  NONE: "Online",
  AWAY: "Away",
  BUSY: "Busy",
};

export function statusName(status: UserStatus): string {
  return statusNames[status];
}

/** Get the presence text of a friend: offline, or the user status. */
export function presenceName(connection: Connection, status: UserStatus): string {
  return connection === "NONE" ? "Offline" : statusNames[status];
}

/** Get the start of the day of a time, in ms. */
function dayOf(time: number): number {
  const date = new Date(time);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** Whether two times are on the same day. */
export function sameDay(a: number, b: number): boolean {
  return dayOf(a) === dayOf(b);
}

const WEEK = 7;

/**
 * Get the heading over a day's messages: Today, Yesterday, the weekday within
 * a week, the month and day this year, else the whole date.
 */
export function dayHeading(time: number, now: number = Date.now()): string {
  const days = Math.round((dayOf(now) - dayOf(time)) / 86_400_000);
  if (days === 0) {
    return "Today";
  }
  if (days === 1) {
    return "Yesterday";
  }
  const date = new Date(time);
  if (days > 0 && days < WEEK) {
    return date.toLocaleDateString(undefined, { weekday: "long" });
  }
  if (date.getFullYear() === new Date(now).getFullYear()) {
    return date.toLocaleDateString(undefined, { day: "numeric", month: "long" });
  }
  return date.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
}

/** Format the time of day, like 18:30. */
export function clock(time: number): string {
  return new Date(time).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

/** Format a day and time, for message info. */
export function dayAndTime(time: number): string {
  return `${dayHeading(time)}, ${clock(time)}`;
}

const UNITS = ["bytes", "KB", "MB", "GB", "TB"];

/** Format a file size, like 12 KB or 3.4 MB. */
export function fileSize(bytes: number): string {
  let size = bytes;
  let unit = 0;
  while (size >= 1000 && unit < UNITS.length - 1) {
    size /= 1000;
    unit++;
  }
  const shown = unit === 0 || size >= 10 ? Math.round(size) : Math.round(size * 10) / 10;
  return `${shown} ${UNITS[unit]}`;
}
