# JS Tox

A Tox chat client for desktops and phones, built with
[NitroUI](https://github.com/margelo/nitro-ui) on the binding in this
repository. It runs on Hermes, and the host loads the Node-API addon of the
binding with `requireNodeAddon`.

It has friend requests, chats with friends and groups, nicknames, away and busy,
and network settings. Messages wait until they can go. The profile and the chats
are in [nitro-mmkv](https://www.npmjs.com/package/nitro-mmkv).

It can have several profiles, all online at once. A linked profile is one more
device of an account that runs on another device, the home. It syncs the events
of the account with `js-toxcore-c/sync` and shows the chats from them. The home
sends our messages.

The tests run the sessions of two clients on this machine, and a linked profile
with a small home:

    bun run test

## Desktop

The Linux target comes from `nitro-ui-linux`, which runs the app in a Qt Quick
window. Build the binding first (`npm install && npm run build` in the root of
this repository), then:

    bun install
    nitro-ui-linux run

## Android

`android/` is the Gradle project, made by the NitroUI starter. The Android
runtime of NitroUI has no Node-API. We patch it in `patches/` to add
`requireNodeAddon`, and to build the addons in `android/node-addons.cmake`
together with the runtime.

While "Stay connected" is on, a foreground service from `Modules/Background`
keeps the app running when it's closed, and new messages show notifications.
Tapping one opens its chat.
The runtime patch also lets the app keep one runtime for the process, so Tox
goes on after the Activity is gone.

`android/build.sh` builds an APK for phones and the emulator, in
`android/shell.nix`, which has toxcore for Android from c-toxcore. Build the
TypeScript of the binding first:

    nix-shell android/shell.nix --run 'android/build.sh js-tox.apk'

The APK is a release build, so it runs without the dev server, but it's
debuggable and signed with the Android debug key.

## Nodes

The client bootstraps from the nodes in `src/nodes.ts`. Run `tools/update-nodes`
before each release to update them from nodes.tox.chat.
