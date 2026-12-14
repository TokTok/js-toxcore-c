export type ProxyType = "NONE" | "HTTP" | "SOCKS5";

export type SavedataType = "NONE" | "TOX_SAVE" | "SECRET_KEY";

export type LogLevel = "TRACE" | "DEBUG" | "INFO" | "WARNING" | "ERROR";

/** A log message from toxcore. `file`, `line` and `func` say where C logged it. */
export interface LogMessage {
  level: LogLevel;
  file: string;
  line: number;
  func: string;
  message: string;
}

/** Options for `new Tox()`. C uses the default for any left out. */
export interface ToxOptions {
  ipv6Enabled?: boolean;
  udpEnabled?: boolean;
  localDiscoveryEnabled?: boolean;
  dhtAnnouncementsEnabled?: boolean;
  proxy?: { type: ProxyType; host: string; port: number };
  startPort?: number;
  endPort?: number;
  tcpPort?: number;
  holePunchingEnabled?: boolean;
  savedata?: { type: SavedataType; data: Uint8Array };
  experimentalGroupsPersistence?: boolean;
  experimentalDisableDns?: boolean;
  /**
   * Called with the messages toxcore logs. Toxcore logs in the middle of
   * calls, where the callback can't use the Tox, so the messages come later
   * in an event loop task.
   */
  logCallback?: (message: LogMessage) => void;
}

/** C names for the addon. It sets only the options that aren't `undefined`. */
export interface NativeOptions {
  ipv6_enabled: boolean | undefined;
  udp_enabled: boolean | undefined;
  local_discovery_enabled: boolean | undefined;
  dht_announcements_enabled: boolean | undefined;
  proxy_type: ProxyType | undefined;
  proxy_host: string | undefined;
  proxy_port: number | undefined;
  start_port: number | undefined;
  end_port: number | undefined;
  tcp_port: number | undefined;
  hole_punching_enabled: boolean | undefined;
  savedata_type: SavedataType | undefined;
  savedata_data: Uint8Array | undefined;
  experimental_groups_persistence: boolean | undefined;
  experimental_disable_dns: boolean | undefined;
  log_callback: ((message: LogMessage) => void) | undefined;
}

export function nativeOptions(options: ToxOptions): NativeOptions {
  return {
    ipv6_enabled: options.ipv6Enabled,
    udp_enabled: options.udpEnabled,
    local_discovery_enabled: options.localDiscoveryEnabled,
    dht_announcements_enabled: options.dhtAnnouncementsEnabled,
    proxy_type: options.proxy?.type,
    proxy_host: options.proxy?.host,
    proxy_port: options.proxy?.port,
    start_port: options.startPort,
    end_port: options.endPort,
    tcp_port: options.tcpPort,
    hole_punching_enabled: options.holePunchingEnabled,
    savedata_type: options.savedata?.type,
    savedata_data: options.savedata?.data,
    experimental_groups_persistence: options.experimentalGroupsPersistence,
    experimental_disable_dns: options.experimentalDisableDns,
    log_callback: options.logCallback,
  };
}
