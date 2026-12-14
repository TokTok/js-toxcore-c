import type { Tox } from "js-toxcore-c";

import { fromHex } from "./hex.ts";

/** A bootstrap node. We also use it as a TCP relay on each of `tcpPorts`. */
export interface Node {
  host: string;
  port: number;
  tcpPorts: readonly number[];
  publicKey: string;
}

/** Bootstrap from the nodes, and add them as TCP relays. */
export function bootstrap(tox: Tox, nodes: readonly Node[]): void {
  for (const node of nodes) {
    const key = fromHex(node.publicKey);
    tox.bootstrap(node.host, node.port, key);
    for (const port of node.tcpPorts) {
      tox.addTcpRelay(node.host, port, key);
    }
  }
}
