# How Peerchat works

Peerchat is one library, `peerchat`, with one control and five Rust commands, built as a hot-reload dylib crate. A message is a row in an append-only file per peer. `send` writes the row as pending and returns at once. A background run calls the other device's `receive` with `peer.service.exec` over the existing peer link, and that call's `OK` is the delivery receipt. Pending rows are retried when the peer fires `peer CONNECT` and on every `send`. Both sides fire `peerchat MESSAGE` so open pages update. The receiving side also raises a Newbound alert.

Peer commands are listed in [peer.md](https://github.com/mraiser/newbound/blob/master/docs/reference/peer.md).

## Parts

| Part | What it is |
|---|---|
| `peerchat.peerchat` control | The page: chat list, thread and message box. Mounted by `_APPS/peerchat/src/html/peerchat/index.html` |
| `flush_on_connect` | Event handler on the control: `peer CONNECT` runs `flush` |
| `data/peerchat/_ASSETS/alerts.json` | Declares the alert kind `peerchat.message`, "New messages", on by default |
| `data/peerchat/_ASSETS/messages.svg` | The app icon |

### Commands

| Command | Readers | Does |
|---|---|---|
| `chats` | admin | Every peer from `peer.peer.peers` as `{id, name, connected, unread, last, time}`. Reads only `peerchat_state`, no chat files |
| `history(peer)` | admin | The conversation, oldest first, the latest 500 rows: `[{id, me, text, time, sent}]`. Marks it read |
| `send(peer, text)` | admin | Trims the text, appends it as pending, starts `deliver` on a new thread, returns `{id, me: true, text, time, sent: false}` |
| `receive(id, text, time, nn_session)` | `peerchat` | The door another device calls. Stores the message once, counts it unread, fires `MESSAGE` and the alert. Returns `OK` |
| `flush(id)` | admin | Runs `deliver` for one peer. The parameter is `id` because the `CONNECT` event's data carries the peer under `id`. Returns `OK` |

The `flush` module also holds the shared helpers: `valid`, `append`, `messages`, `state`, `touch`, `nudge` and `deliver`.

## A message, step by step

1. The page calls `send(peer, text)`. `send` checks the peer ID and the length, then appends `{id, me: true, text, time}` to `runtime/peerchat/chats/<peer>.jsonl`. `touch` sets the list preview. The page shows the row with "· waiting".
2. `send` spawns `deliver(peer)`. Only one delivery run per peer is active at a time. A second run returns at once.
3. `deliver` folds the file with `messages()`, takes every own row without an `ack`, and calls `peer.service.exec(peer, "peerchat", "receive", {id, text, time})` for each, oldest first.
4. On the other device, `receive` takes the sender from `nn_session.username`. It refuses a sender that isn't a peer ID, an empty or over-long text, and an `id` over 64 bytes.
5. If no incoming row from that peer has this `id` yet, `receive` appends `{id, me: false, text, time: <now>, sent_time: <sender's time>}`, adds 1 to the unread count, fires `peerchat MESSAGE {peer}` and fires `app NOTIFY` with the alert. A repeated `id` is not stored again. In both cases it returns `OK`.
6. Back on the sender, a reply of `{status: "ok", msg: "OK"}` appends the receipt row `{ack: <id>, time}` and fires `MESSAGE`. The page reloads the thread and shows ✓.
7. Any other reply stops the run. The rest stay pending, so order holds. After the last row, `deliver` reads the file again and repeats until nothing is pending.

**Retries.** A pending row is sent again by the next `send` to that peer and by `flush` when the peer's `CONNECT` fires. Nothing retries on a timer.

**Reading.** `history` calls `touch(peer, "", 0, -1)`, which sets unread to 0. The page calls `history` when a conversation opens, when `MESSAGE` names the open peer, and when the 15 s poll finds unread rows for the open peer.

**The page.** It subscribes to `peerchat MESSAGE` and `peer UPDATE` once the websocket is open, and calls `chats` every 15 s anyway. Every 2 s, and when the open conversation changes, it claims the alert tag `peerchat-<peer>` through `window.NBAlerts`. Alerts honors a claim only while that tab is visible.

## Data

| What | Where |
|---|---|
| Conversations | `runtime/peerchat/chats/<peer uuid>.jsonl`, one JSON row per line, append-only. Message rows: own `{id, me: true, text, time}`, incoming `{id, me: false, text, time, sent_time}`. Receipt rows: `{ack, time}` |
| Unread counts and previews | The record `peerchat_state` in the `runtime` library (`data/runtime/peer/chat/_sta/te__/peerchat_state`): `{<peer>: {unread, last, time}}`. `last` is the first 120 characters of the newest message |
| Alert kind | `data/peerchat/_ASSETS/alerts.json`: `peerchat.message`, "New messages", `default: true` |

Message IDs are `<time>-<process id>-<counter>` in hex, made by the sender. An incoming row's `time` is when it arrived. The sender's time is kept as `sent_time` and not shown.

Nothing conversational is stored in the library or the repository.

## Over the network

- One call goes peer to peer: `peerchat.receive` with `{id, text, time}`, over Newbound's encrypted peer link. Its reply is the receipt.
- `MESSAGE` events, the unread state and alerts stay on the device that made them.
- No outside server is used.

## Security

- The library's readers are `["peerchat"]`. `chats`, `history`, `send` and `flush` have empty readers, so only admins can call them. Only an admin can use the page.
- `receive` lists `peerchat`, so a peer in the `admin` or `peerchat` group on the receiving device can call it. Any other peer is refused by the access check, and its messages stay pending on the sender.
- `receive` takes the sender from the authenticated connection (`nn_session.username`), never from the message, and refuses a session whose user isn't a 36-character peer ID.
- Every peer ID is checked by `valid` (36 characters, hex digits and `-`) before it becomes a file name.
- The page inserts message text with `.text()`, never as HTML.
- `MESSAGE` carries only `{peer}`. A page reads messages through the admin-only `history`.
- The alert's link is `../peerchat/index.html#<peer>`. A link with a peer ID in the hash only opens that conversation.

## Settings

Peerchat has no settings of its own. The one switch is the alert kind:

| Key | Default | Changes |
|---|---|---|
| `peerchat.message` (Settings → Alerts → **New messages**) | on | Raises an alert for each new incoming message |

## Limits and edge cases

| What | Value | Where it's set |
|---|---|---|
| Message text | 1 to 16,000 bytes, after trimming | `MAX_TEXT` in `flush` |
| Message box | 16,000 characters | `maxlength` in the control HTML |
| Message `id` accepted by `receive` | 64 bytes | `receive` |
| Rows returned by `history` | 500, newest | `history` |
| List preview | 120 characters | `touch` |
| Page poll | 15 s | control JS |
| Alert claim refresh | 2 s | control JS |
| One pane at a time | 640 px wide or less | control CSS |
| Wait for a peer's reply | 120 s, then the link is closed for reconnect | `peer.service.exec` (core) |
| Alert title and body | 80 and 200 characters | core Alerts |
| Alerts per app | 30 a minute; the rest are dropped | core Alerts |

- Text only, one-to-one. No groups, attachments, edits or deletes, and no command that deletes a conversation.
- The box limit counts characters and the server limit counts bytes. Text with non-ASCII characters can pass the box and then be refused by `send` with "message too long". The page returns the text to the box.
- `messages()` reads the whole file. `history`, every `receive` (for the duplicate check) and every delivery pass do that, and the files never shrink.
- A peer that doesn't answer delays later messages to that peer for up to 120 s per attempt.
- If `send` runs while a delivery run to the same peer is finishing, its own `deliver` returns at once because the peer is busy. The new message stays pending until the next `send` or `CONNECT`.
- The page doesn't show why a message is pending.
- With the websocket down, the poll reloads the thread only when the open peer has unread rows. The ✓ on a sent message then waits until the conversation is opened again.
- A conversation left open in a hidden tab is marked read as each message arrives, so its unread count stays at 0.
- `chats` lists only current peers. Removing a peer hides its conversation. The file stays.
- If `#<peer>` names a device that isn't a current peer, the conversation opens with an empty header.
- On a Newbound without Alerts, `app NOTIFY` has no handler and nothing appears.

## Feature checks

Setup for every check unless it says otherwise: two Newbound instances, A and B, connected as peers, both with Peerchat, each giving the other the `peerchat` group, signed in as admin on both. Peerchat has no automated tests.

| ID | Steps | Expected | Test |
|---|---|---|---|
| `CHAT-01` | Open Peerchat on A; stop B | B is listed; its dot is green, then gray | *none* |
| `CHAT-02` | Send 3 messages from B; open Peerchat on A | B's row shows the last message, its time and badge 3 | *none* |
| `CHAT-03` | Connect a third peer C with no messages | B (with messages) is first; C follows, online peers before offline ones, then by name | *none* |
| `CHAT-04` | Look at rows with messages from today, yesterday and older | Time of day, "Yesterday", the date | *none* |
| `CHAT-05` | Open Peerchat on an instance with no peers | "No peers yet. Connect to one in the Peers app." with a **Peers** link | *none* |
| `CHAT-06` | Click B on A; then stop B | Header shows B's name and "online", then "offline - messages wait until they connect" | *none* |
| `CHAT-07` | Type a line, Shift+Enter, a second line, Enter | One message with two lines; **Send** is disabled while the box is empty | *none* |
| `CHAT-08` | Send "  hi  " | Stored and shown as "hi" | *none* |
| `CHAT-09` | Send a message to B | "· waiting", then ✓ when B has it | *none* |
| `CHAT-10` | Send one message of 9,000 "é" characters (18,000 bytes) | "That message could not be saved" with "message too long"; the text is back in the box | *none* |
| `CHAT-11` | Open a peer with no conversation | "No messages yet. Say hello." | *none* |
| `CHAT-12` | Open a conversation with messages on several days | Day labels **Today**, **Yesterday**, the date; times as hh:mm | *none* |
| `CHAT-13` | Stop B; send 2 messages from A; start B | Both show "· waiting", then ✓ after B connects | *none* |
| `CHAT-14` | Remove `peerchat` from A on B; send 2 messages from A; give `peerchat` back; send a third | The first 2 arrive before the third, in order | *none* |
| `CHAT-15` | Call B's `receive` twice from A with the same `id` | One row on B; both calls return `OK` | *none* |
| `CHAT-16` | On B, remove `peerchat` and `admin` from A; send from A | A's message stays "· waiting"; nothing appears on B | *none* |
| `CHAT-17` | Open Peerchat on B; send from A | The message appears on B without a reload | *none* |
| `CHAT-18` | On B, open the conversation with unread messages | The badge clears; `chats` reports unread 0 | *none* |
| `CHAT-19` | Have more than 500 messages in one conversation | The thread shows the newest 500 | *none* |
| `CHAT-20` | Send messages; restart A | Conversation and unread counts are unchanged | *none* |
| `CHAT-21` | On B, open another app with ⌂; send from A. Then hide B's browser and send again | A pop-up with A's name and the text; then a system notification | *none* |
| `CHAT-22` | Click the alert | Peerchat opens at A's conversation | *none* |
| `CHAT-23` | On B, open A's conversation in a visible tab; send from A | No pop-up or notification for it | *none* |
| `CHAT-24` | On B, turn off Settings → Alerts → **New messages**; send from A | No alert; the message still arrives | *none* |
| `CHAT-25` | Open Peerchat at 390 px wide; click a peer; press ‹ | One pane at a time; ‹ returns to the list | *none* |
| `CHAT-26` | Open `/peerchat/index.html#<B's id>` | B's conversation opens; nothing is sent | *none* |
| `CHAT-27` | Press ⌂; then sign out and open Peerchat | Applications opens; then the sign-in page | *none* |
