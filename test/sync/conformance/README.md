# Sync conformance cases

Data defining what every `doc/account-sync.md` (in rs-toxcore-c) implementation
must compute. Cases live in rs-toxcore-c's `sync/conformance`, run by
`sync/tests/conformance_test.rs`. bTox's `tools/update-sync-conformance`
copies them to `test/sync/conformance`, run by `test/sync/conformance_test.dart`.

`tox_sync` is the reference. Write a case's inputs, then run:

```
BLESS=1 bazel run //rs-toxcore-c:tox_sync_conformance_test
```

to fill in its results, which are reviewed before committing.

## Values

Values are JSON:

- Bytes, keys, and IDs are lowercase hex.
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

A case's `events` are listed in order, each after any event it references:

- Events override the file's `defaults`. Unless given, `parents` is empty and
  `rank` is `0` (or `1` + the highest preceding parent's rank).
- `{"chain": "c", "count": n}` creates `n` notices (`c0` to `c{n-1}`), each
  parenting the next, starting after `after` if given. Notice `i` has text
  `"i"` and time `i`. A chain's name stands for all its notices.
- `{"raw": hex}` is raw bytes (not necessarily an event).

## Results

Unordered protocol lists are sorted for comparison: replies, `Summary` entries
(plus their heads and `Want` IDs), a `History`'s `before`, and account state.
Events stay in send order.

Account state is produced by the spec's merge rules over its events: wanted
friends or friend requests, kept facts, merges, relay bots, reads, settings
(with their encoding), and invites. Folding the same events in any order must
yield the same state.

## Files

- `codec.json`:
  - graph, blob, and heads IDs
  - encoding and decoding events and session messages, plus decoding
    older, newer, and malformed bytes
  - packets
  - editing a setting kept from a newer version
  - pairing links
- `state.json`: account states and updated live facts.
- `store.json`: accepted events, heads, where history stops, and display
  order.
- `session.json`: store answers and step-by-step replica runs: `receive` a
  message, go `offline`, `author` an event (pushed to the home), `home_add`
  events to the home, and `converse` with it until done, starting from a
  `"session"` (`Hello` and the home's `Summary`) or given messages. The home
  answers from its store (including `History`), and `"role": "home"` answers
  are only the home's to give.
- `view.json`: chats as clients show them (see Views below).
- `view_random.json`: random chats as clients show them (see Views below).
- `home.json`: homes taking events from devices (see Homes below).
- `device.json`: devices answering events from their home (see Devices below).

## Views

The library has no view of a chat. Each client runs the view cases with its
own model, so we write the `view` of a case by hand. Blessing fills in only the
events' `bytes`.

A client decodes the `bytes` and shows the chat `chat` (`{"friend": key}` or
`{"group": id}`) of the account `keys.me`. The view lists the messages and
files of that chat in display order, without notices. A reason the home gave
for refusing an event counts only where the chat shows it. Each entry has:

- `kind`: `"text"` or `"file"`.
- `text`: the message, or the name of the file.
- `mine`: whether we wrote it.
- `state`: for our own, `"pending"` until the home sends it, then `"sent"`,
  and `"delivered"` when the friend has it, or `"failed"` when the home refused
  it or couldn't send it. For others, `"received"`.
- `reason`: on a failed entry, the reason the home gives.

`view_random.json` has random chats instead, with histories that a home and
its devices write. The home writes nothing, `Refused`, `Sent`, or `Sent` and
then `Delivered` about a message from us, and nothing, `Refused` or one
`FileEnded` about a file from us. A seeded generator in
`tests/conformance_test.rs` makes the cases. The views come from `model_view`
in the same file, as we would write them by hand. The `story` of a case tells
its history in words. Blessing writes the whole file again.

The blobs in `held` are on the device already, like the blob of a file that
the device sent. A runner stores them for the client before the events.

Runners: `apps/toxxi/tests/view_conformance_test.rs` in toxxi,
`Tox.Client.LinkedSpec` in hs-tox, `ViewConformanceTest` in kTox and
`test/models/view_conformance_test.dart` in bTox.

## Homes

Each home runs the home cases with its own model. As for the view cases,
blessing fills in only the events' `bytes`. The account of the home is
`keys.me` and its device is `keys.device`. Its Tox is in the chats that `home`
lists. The home takes the event of a case from the device in session, and the
`outcome` is one of:

- `"sends"`: it sends the message to the chat.
- `"fetches"`: it asks the device for the blob of the file, to send it on.
- `"refused"`: it writes a `Refused` for the event, giving a reason.
- `"dropped"`: none of these, as for an event the device may not write.

The groups in `home.away` are in the Tox of the home too, but not connected
now, as after a restart. The groups in `home.gone` were in it, but Tox lost
them, as after a kick. In a case with `away`, the home gets the event while the
home is out of that group. `away` is the outcome then, and `"waits"` there
means that none of the outcomes happens yet. The home then restarts and gets
back into the group, and joins a gone group again. `outcome` is what the home
does then. Any other `away` is the same as `outcome`.

An outcome that depends on what a home can do is a choice, in `away` too:
`{"with_group_files": …, "without": …}` for whether the home shares files in
groups.

Runners: `apps/toxxi/tests/home_conformance_test.rs` in toxxi,
`Tox.Client.HomeSpec` in hs-tox and `HomeConformanceTest` in kTox.

## Devices

Each device with an auto-accept size runs the device cases with its own model.
As for the home cases, blessing fills in only the events' `bytes`. The account
is `keys.me`, the device is `keys.device`, and its auto-accept size is
`auto_accept`. The device gets the events of a case from its home in session.
`accepts` lists the files it then accepts by itself, with `FileAnswered`, and
it accepts no others.

Runners: `Tox.Client.LinkedSpec` in hs-tox, `LinkedConformanceTest` in kTox
and `test/sync/device_conformance_test.dart` in bTox.
