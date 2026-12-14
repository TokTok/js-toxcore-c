# Sync conformance cases

Test data defining the expected behaviour of every `doc/account-sync.md` (in
rs-toxcore-c) implementation. Cases live in `sync/conformance` in rs-toxcore-c
and run via `sync/tests/conformance_test.rs`. In bTox,
`tools/update-sync-conformance` copies them to `test/sync/conformance` for
`test/sync/conformance_test.dart`.

`tox_sync` is the reference. Add test inputs and run:

```
BLESS=1 bazel run //rs-toxcore-c:tox_sync_conformance_test
```

This fills in the expected results. Review them before committing.

## Values

Values are JSON:

- Bytes, keys, and IDs use lowercase hex.
- Enums are `"tag"` (fieldless) or `{"tag": fields}`, using `account-sync.md`
  names in `snake_case` (`{"notice": {"text": "hi"}}`, `"account"`,
  `{"friend": "<key>"}`). Tox values use names like `"udp"`. Message kinds
  are `"normal"` and `"action"`.
- Absent options are `null`.
- Unknown value kinds (or known kinds with an unknown Tox value or
  chat-invite kind) become `{"unknown": kind}` and show nothing. An unknown
  `PictureFormat` becomes `"original"`, matching its behaviour.
- Messages a version ignores (including unknown call actions) are `null`.
  Undecodable data is `"error"`.

## Labels

Behaviour cases assign labels to components. A label can be used anywhere its
value is expected:

| Label    | Value            | From                                                                                                              |
| -------- | ---------------- | ----------------------------------------------------------------------------------------------------------------- |
| `%name`  | a key            | the file's `keys`                                                                                                 |
| `&name`  | a `ChatId`       | the file's `chats`                                                                                                |
| `$name`  | a graph's ID     | the file's `graphs`: `{"account": key}`, `{"friend": [account, friend]}`, `{"group": id}` or `{"conference": id}` |
| `@label` | an event's ID    | the case's `events`                                                                                               |
| `#label` | an event's bytes | the case's `events`                                                                                               |

List `events` in dependency order so every event appears after any event it
references:

- Events override `defaults`. Unless given, `parents` is empty and `rank` is `0`
  (or `1` + the highest preceding parent rank).
- `{"chain": "c", "count": n}` creates `n` notices (`c0` to `c{n-1}`), each
  parenting the next, starting after `after` if given. Notice `i` has text
  `"i"` and time `i`. The chain name stands for all notices in the chain.
- `{"raw": hex}` is raw bytes (not necessarily an event).

## Results

Unordered protocol lists are sorted for comparison: replies, `Summary` entries
(including heads and `Want` IDs), `History.before`, and account state. Events
stay in send order.

Account state follows the spec merge rules over events: wanted friends or
friend requests, retained facts, merges, relay bots, reads, settings (with
encoding), and invites. Folding the same events in any order must produce the
same state.

## Files

- `codec.json`:
  - graph, blob, and heads IDs
  - encoding and decoding events and session messages, plus decoding
    older, newer, and malformed bytes
  - packets
  - editing an unknown setting preserved from a newer version
  - pairing links
- `state.json`: account states and updated live facts.
- `store.json`: accepted events, heads, history cutoffs, and display order.
- `session.json`: store answers and step-by-step replica runs: `receive` a
  message, go `offline`, `author` an event (pushed to the home), `home_add`
  events to the home, and `converse` with it until done, starting from a
  `"session"` (`Hello` and the home `Summary`) or given messages. The home
  answers from local storage (including `History`); only the home produces
  `"role": "home"` replies.
- `view.json`: chats as clients show them (see Views below).
- `view_random.json`: random chats as clients show them (see Views below).
- `home.json`: homes taking events from devices (see Homes below).
- `device.json`: devices answering events from their home (see Devices below).

## Views

The library has no view of a chat. Each client runs the view cases with its
own model, so we write the `view` of a case by hand. Blessing fills in only the
events' `bytes`.

A client decodes `bytes` and shows `chat` (`{"friend": key}` or `{"group": id}`)
for account `keys.me`. The view lists messages and files in display order
without notices. Refusal reasons count only when shown in the chat. Each entry
has:

- `kind`: `"text"` or `"file"`.
- `text`: message body or file name.
- `mine`: whether we wrote it.
- `state`: for outgoing entries, `"pending"` until sent by the home, then
  `"sent"`, and `"delivered"` once the friend receives the message (or
  `"failed"` if refused or unable to send). For incoming entries, `"received"`.
- `reason`: refusal reason reported by the home on failed entries.

`view_random.json` contains random chats with histories written by a home and
devices. The home writes nothing, `Refused`, `Sent`, or `Sent` then `Delivered`
for an outgoing message, and nothing, `Refused` or one `FileEnded` for an
outgoing file. A seeded generator in `tests/conformance_test.rs` builds the
cases, and `model_view` computes the expected views. The `story` field describes
the case in prose. Blessing regenerates the whole file.

Blobs in `held` already exist on the device (for example, a file sent by that
device). Runners store these blobs before replaying events.

Runners: `apps/toxxi/tests/view_conformance_test.rs` in toxxi,
`Tox.Client.LinkedSpec` in hs-tox, `ViewConformanceTest` in kTox and
`test/models/view_conformance_test.dart` in bTox.

## Homes

Each home runs the home cases with its own model. As for the view cases,
blessing fills in only the events' `bytes`. The account of the home is
`keys.me` and its device is `keys.device`. Its Tox is in the chats that `home`
lists. The home takes the event of a case from the device in session, and the
`outcome` is one of:

- `"sends"`: send the message to the chat.
- `"fetches"`: request the file blob from the device before sending.
- `"refused"`: record a `Refused` event with a reason.
- `"dropped"`: ignore the event (for example, when the device is not allowed to
  write it).

Groups in `home.away` belong to the home Tox instance but are temporarily
disconnected (as after a restart). Groups in `home.gone` were removed from Tox
(as after a kick). In a case with `away`, the home receives the event while out
of that group. `away` gives the immediate outcome (`"waits"` means deferred).
The home then restarts, reconnects to away groups, and rejoins gone groups.
`outcome` gives the result after reconnecting. Any other `away` matches
`outcome`.

An outcome that depends on what a home can do is a choice, in `away` too:
`{"with_group_files": …, "without": …}` for whether the home shares files in
groups.

Runners: `apps/toxxi/tests/home_conformance_test.rs` in toxxi,
`Tox.Client.HomeSpec` in hs-tox and `HomeConformanceTest` in kTox.

## Devices

Each device with an auto-accept size runs the device cases with its own model.
As for the home cases, blessing fills in only the event `bytes`. The account is
`keys.me`, the device is `keys.device`, and the auto-accept limit is
`auto_accept`. The device receives the case events from the home in session.
`accepts` lists the exact files auto-accepted with `FileAnswered`.

Runners: `Tox.Client.LinkedSpec` in hs-tox, `LinkedConformanceTest` in kTox
and `test/sync/device_conformance_test.dart` in bTox.
