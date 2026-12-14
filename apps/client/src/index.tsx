// Ahead of everything else on purpose: see the module.
import "./earlyGlobals.ts";
import "nitro-ui-runtime";
import { Background } from "app-background";
import { Tox, type ToxOptions } from "js-toxcore-c";
import { MMKV } from "nitro-mmkv";
import { Application, renderRoot, ViewController, Window } from "nitro-ui-renderer";
import { createElement } from "react";

import { App } from "./App.tsx";
import { device } from "./device.ts";
import { callMedia } from "./media.ts";
import { LinkedSession } from "./linked.ts";
import { bootstrap, type Node } from "./node.ts";
import { builtInNodes } from "./nodes.ts";
import { Profiles } from "./profiles.ts";
import { LocalSession, type Files } from "./session.ts";

const background = new Background();

/** Session adapter for device file operations. */
const files: Files = {
  openRead: (uri) => device.openRead(uri),
  openWrite: (path) => device.openWrite(path),
  read: (handle, position, length) => new Uint8Array(device.read(handle, position, length)),
  write: (handle, position, data) =>
    device.write(handle, position, data.slice().buffer as ArrayBuffer),
  close: (handle) => device.close(handle),
  sizeOf: (path) => device.sizeOf(path),
  remove: (path) => device.remove(path),
  rename: (from, to) => device.rename(from, to),
};

function open(options: ToxOptions, nodes: readonly Node[]): Tox {
  const tox = new Tox(options);
  bootstrap(tox, [...nodes, ...builtInNodes]);
  return tox;
}

const profiles = new Profiles({
  storage: (id) => new MMKV({ id }),
  start: (store, platform) =>
    store.link === undefined
      ? new LocalSession(store, open, platform)
      : new LinkedSession(store, open, platform),
  platform: {
    get visible() {
      return background.visible;
    },
    deviceName: background.deviceName,
    files,
    dir: `${device.filesDir}/profiles`,
    media: callMedia((on, video) => background.inCall(on, video)),
    ring: (tag, title, video) => background.ring(tag, title, video),
    setStayConnected: (stayConnected) => {
      background.stayConnected = stayConnected;
    },
    notify: (tag, title, text) => background.notify(tag, title, text),
    cancel: (tag) => background.cancel(tag),
  },
});
background.onVisibleChanged = (visible) => {
  if (visible) {
    profiles.onScreen();
  }
};
background.requestPermission();

Application.registerRoot((scene) => {
  const controller = new ViewController();
  const window = new Window(scene, controller);
  renderRoot(
    createElement(App, {
      profiles,
      onReady: (opener) => {
        background.onOpen = (tag) => opener.openChat(tag);
        background.onCall = (tag, answer) => opener.answer(tag.slice(0, tag.indexOf("/")), answer);
        device.onShared = (shared) => {
          const texts = shared.text === "" ? [] : [shared.text];
          opener.share(
            texts,
            shared.files.map((f) => ({ uri: f.uri, name: f.name, size: f.size }))
          );
        };
      },
    }),
    controller
  );
  return window;
});
