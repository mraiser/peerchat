# How Peerchat works

## TL;DR

- One library, `peerchat`: one control, one event handler, one timer and 33 Rust commands, built as a hot-reload dylib crate.
- A conversation is an append-only file of rows: messages, events (edit, delete, reaction, timer, clear) and receipts. The page reads it folded.
- Protocol version 2: messages and events go to the peer's `inbox`. `version` tells the sender which door to use. `receive`, the version 1 door, is unchanged, so an older Peerchat still gets plain text.
- A file never rides in a message. The message carries a descriptor. The receiver calls the sender's `pull`, which streams the bytes over a peer stream, apart from the text queue.

## Overview

`post` (or `attach`, `edit`, `react`, `delete`, `set_ttl`, `clear`) appends a row as pending and returns at once. A background `deliver` run asks the peer's version once, then sends every pending row, oldest first, with `peer.service.exec`: to `inbox` on a version 2 peer, to `receive` on a version 1 peer. The call's `OK` is the delivery receipt. Pending rows are retried when the peer fires `peer CONNECT` and on every new row. Both sides fire `peerchat MESSAGE` so open pages update. The receiving side raises a Newbound alert unless the chat is muted. When a message describes a file, the receiver pulls it in the background.

Peer commands are listed in [peer.md](https://github.com/mraiser/newbound/blob/master/docs/reference/peer.md).

## Parts

| Part | What it is |
|---|---|
| `peerchat.peerchat` control | The page: chat list, conversation, message box, chat info. Mounted by `_APPS/peerchat/src/html/peerchat/index.html`. It's on Newbound's kit: `app:ui` and the shared `app:header` (⌂, **Peerchat** ▸ the chat, Newbound search, Show details, ⚙, `?`, the bell, You), in the kit's page frame. It starts in `uiReady` and needs `ui.version` 5; on an older Newbound it says so, with links to Peers and All apps |
| `flush_on_connect` | Event handler on the control: `peer CONNECT` runs `flush` |
| `sweep_expired` | Timer: runs `sweep` every 5 minutes, first 1 minute after start |
| `data/peerchat/_ASSETS/alerts.json` | Declares the alert kind `peerchat.message`, "New messages", on by default |
| `data/peerchat/_ASSETS/emoji.json` | The emoji list for the picker. It ships with Peerchat, so the picker works offline |
| `data/peerchat/_ASSETS/messages.svg` | The app icon: the icon kit's Peerchat tile (1.5.1) |

### Commands

Readers `admin` means the command's readers are empty, so only admins can call it. Readers `peerchat` means a peer in the `admin` or `peerchat` group can call it.

| Command | Readers | Does |
|---|---|---|
| `chats` | admin | Every peer from `peer.peer.peers` as `{id, name, connected, v, unread, last, last_me, time, mute, bg, ttl}`. Starts a version probe for connected peers. Purges expired rows in chats with a timer |
| `history(peer)` | admin | The folded conversation, oldest first, the latest 500. Purges expired rows first. Marks it read |
| `post(peer, text, ents, reply)` | admin | A message with formatting and an optional reply |
| `send(peer, text)` | admin | Plain text, trimmed. Kept from version 1 |
| `edit(peer, id, text, ents)` | admin | Edits your own message |
| `delete(peer, ids, everyone)` | admin | Up to 500 messages. `everyone: false` writes a `local` event that is never sent |
| `react(peer, id, emoji)` | admin | One reaction per person per message. `""` takes it back |
| `upload(uid, offset, chunk)` | admin | The page's file upload, in 4 MB chunks, to `runtime/peerchat/tmp/<uid>.part`. The offset has to match what's there |
| `attach(peer, uid, file, text, ents, reply)` | admin | Moves a finished upload to `media/<peer>/<fid>.bin` and posts the message |
| `fetch(peer, id)` | admin | Starts the download of a message's file |
| `transfers()` | admin | Downloads in progress: `{peer, fid, done, total, state}`. `state` is `going`, `done` or the error |
| `media(peer, fid, dl)` | admin | Serves a file of this chat to the page |
| `unfile(peer, id)` | admin | Deletes a message's file from this device and keeps the message |
| `search(query)` | admin | Text and file names in every chat file on this device, from 2 characters, newest 200 |
| `export(peer)` | admin | Every folded message, for the page's text export |
| `export_zip(peer, tz)` | admin | Writes `runtime/peerchat/exports/<peer>.zip`: `chat.txt` and `media/NNN-<name>` |
| `export_file(peer, name)` | admin | Serves that zip as a download |
| `stickers()` | admin | This device's stickers |
| `sticker_add(uid, mime, w, h)` | admin | Turns an upload into a sticker |
| `sticker_remove(sid)` | admin | Removes one |
| `sticker(sid, v)` | admin | Serves one to the page |
| `send_sticker(peer, sid, reply)` | admin | Copies a sticker into the chat's media and posts it as `kind: "sticker"` |
| `chat_settings(peer, settings)` | admin | Sets `mute` and `bg` for one chat, on this device |
| `bg_photo(peer, uid, from)` | admin | A photo background, from an upload or from a message (`from: "message"`) |
| `bg(peer, v)` | admin | Serves the photo background, with its type read from the file's first bytes |
| `set_ttl(peer, ttl)` | admin | Sets the disappearing-messages timer and posts a `ttl` event |
| `sweep()` | admin | Purges expired rows in every chat. Run by `sweep_expired` |
| `clear(peer, everyone)` | admin | Wipes the chat file and its media folder. `everyone: true` posts a `clear` event |
| `flush(id)` | admin | Forgets the peer's version and runs `deliver`. The parameter is `id` because the `CONNECT` event's data carries the peer under `id` |
| `version()` | `peerchat` | Returns 2 |
| `inbox(id, item, nn_session)` | `peerchat` | The version 2 door: messages and events |
| `receive(id, text, time, nn_session)` | `peerchat` | The version 1 door: plain text. Unchanged |
| `pull(fid, nn_session)` | `peerchat` | Streams one file of the caller's chat back to the caller |

The `flush` module also holds the shared helpers: `rows`, `messages` (the fold), `append`, `post_row`, `deliver`, `peer_version`, `download`, `purge`, `wipe`, `clean_ents`, `clean_file`, `touch`, `refresh_last`, `prefs`, `set_prefs`, `alert`, `nudge` and the zip writer.

## Protocol version 2

### The version check

`peer_version(peer)` calls the peer's `version`:

| Reply | Version |
|---|---|
| `OK` with a number | that number (2 today) |
| `Unknown command…` | 1, an older Peerchat |
| anything else (offline, refused) | 0, not known |

A known version is kept in memory until the peer's next `CONNECT`, when `flush` forgets it. `chats` also probes connected peers in the background, so the page can show the **Older Peerchat** note.

### Delivery

`deliver(peer)` runs once per peer at a time. A second run returns at once. It reads the file, takes every row of mine with no `ack` and no `local` flag, and:

- Version 0: stops. Everything stays pending.
- Version 2: calls `inbox` with `{id, item}`. `item` is the row without `me` and `id`.
- Version 1: calls `receive` with `{id, text, time}`. A file becomes a note in the text: `[<name> · <size>. Update Peerchat to receive files.]`, or `[A sticker. Update Peerchat to see it.]`. Formatting and the reply are dropped. Events are skipped for this run and stay pending, so they don't hold up messages.

A reply of `{status: "ok", msg: "OK"}` appends the receipt `{ack: <id>, time}` and fires `MESSAGE`. Any other reply stops the run, so order holds. If `inbox` answers `Unknown command` (the peer went back to an older Peerchat), the version is forgotten and asked again next time. After the last row, `deliver` reads the file again and repeats until nothing is pending.

### What `inbox` accepts

`inbox` takes the sender from `nn_session.username`, never from the item. It refuses an `id` that's empty or over 64 bytes. An `id` it already has from that peer returns `OK` and stores nothing.

| `item.ev` | Item | On arrival |
|---|---|---|
| none | `{text, time, ents?, file?, ttl?, reply?, rme?}` | Stores the message, counts it unread, raises the alert, and starts the download of a small file (see below). Text up to 16,000 bytes; text can be empty only when there's a file |
| `edit` | `{target, tme, text, ents?}` | Replaces the text. The fold applies it only when the editor wrote the message |
| `del` | `{target, tme}` | Removes the message and its file |
| `react` | `{target, tme, emoji}` | One reaction per person. `emoji` up to 64 bytes, no spaces or control characters. `""` takes it back |
| `ttl` | `{ttl}` | Sets the chat's timer on this device too, and adds a line to the chat |
| `clear` | none | Wipes this device's copy of the chat and adds a line to the chat |

`tme` and `rme` say whether the target or the quoted message is the sender's own. `inbox` flips them, because the sender's own message is the receiver's incoming one. A message is keyed by `(me, id)`, since IDs are unique per sender only.

`ents` is a list of `{t, o, l}` over the text, in UTF-16 units (as the browser counts). `t` is one of `b i u s code pre quote spoiler link date`. A `link` carries `u`, which must start with `https://`, `http://` or `mailto:` and be 2,048 bytes at most. A `date` carries `d`, epoch milliseconds. `clean_ents` drops anything else and anything outside the text, and keeps at most 200. A peer can't send markup.

### Files

A message carries only a descriptor:

```
{fid, name, size, type, kind, w?, h?, dur?, wave?}
```

`kind` is one of `photo video file voice round bg sticker`. `clean_file` keeps only the last part of the name (no path, no `:` or control characters, 200 characters at most), a size from 0 to 2 GB, a type made of plain characters (else `application/octet-stream`), `w`, `h` and `dur` as numbers, and `wave`, the voice message's 40-letter waveform.

The bytes live in `runtime/peerchat/media/<peer>/<fid>.bin` on both devices. To get them:

1. The receiver's `download(peer, fid, size)` calls the sender's `pull(fid)`.
2. `pull` finds the file in the caller's own chat folder, opens a stream with `peer.service.new_stream`, and returns `{stream, size}`. A thread writes the file to the stream in 16,000-byte pieces with `stream_write`, then closes it.
3. The receiver joins the stream with `get_stream`, writes to `<fid>.part`, and renames it into place when every byte has arrived.
4. A size that differs from the descriptor, a short stream, or 30 s with no data leaves no file. The reason goes to `transfers` for the page.

`inbox` starts the download by itself for `photo`, `voice`, `round`, `bg` and `sticker` of 20 MB or less. Everything else waits for `fetch`. The stream runs apart from `deliver`, so text never waits for a file.

### What an older Peerchat sees

A version 1 peer has `receive` and no `inbox`, `pull` or `version`. From a version 2 sender it gets:

- Each message as plain text, without formatting or the quote.
- A note instead of a file or sticker.
- No edits, deletions, reactions, timer or clear requests. They stay pending on the sender until the peer updates. Then the next delivery run sends them in order.

A version 1 peer sends to a version 2 peer through `receive`, which stores plain text as before.

## Data

| What | Where |
|---|---|
| Conversations | `runtime/peerchat/chats/<peer uuid>.jsonl`, one JSON row per line, append-only (see below) |
| Files | `runtime/peerchat/media/<peer uuid>/<fid>.bin` |
| Uploads in progress | `runtime/peerchat/tmp/<uid>.part` |
| Stickers | `runtime/peerchat/stickers/<sid>`, listed in `stickers.json` there |
| Photo backgrounds | `runtime/peerchat/bg/<peer uuid>` |
| Zip exports | `runtime/peerchat/exports/<peer uuid>.zip`, the last one per chat |
| Unread counts, previews, chat settings | The record `peerchat_state` in the `runtime` library: `{<peer>: {unread, last, last_me, time, mute, bg, ttl}}`. `last` is the first 120 characters of the newest message's preview |
| Browser settings | `localStorage` keys `peerchat.enterSends`, `micMode`, `suggestBg`, `pickerTab`, `recentEmoji` and `heard` (voice messages already played) |
| Alert kind | `data/peerchat/_ASSETS/alerts.json` |

Rows in a conversation file:

| Row | Fields |
|---|---|
| My message | `{id, me: true, text, time, ents?, file?, reply?, rme?, ttl?}` |
| Incoming message | `{id, me: false, text, time, sent_time, ents?, file?, reply?, rme?, ttl?}` |
| Event | `{id, me, ev, target?, tme?, text?, ents?, emoji?, ttl?, time, local?}` |
| Receipt | `{ack, time}` |

`messages()` folds the rows: it drops receipts and marks acknowledged messages `sent`, applies events in file order, turns `ttl` and `clear` events into lines in the chat (`sys`), hides expired messages, and adds `have` (the file is on this device). An incoming message's `time` is when it arrived. The sender's time is kept as `sent_time` and not shown.

Message IDs are `<time>-<process id>-<counter>` in hex, made by the sender. A file's `fid` is the message ID without dashes.

Nothing conversational is stored in the library or the repository.

## Disappearing messages

- `set_ttl` stores the timer in `peerchat_state` and posts a `ttl` event, which sets the same timer on the peer. Valid values are 0 (off) or 60 seconds to 1 year. The page offers **1 day**, **1 week** and **1 month**.
- `post_row` copies the chat's timer onto each new message row as `ttl`. Events don't get one.
- A message is expired when `time + ttl` has passed. `time` is when it was sent on the sender and when it arrived on the receiver.
- `messages()` hides expired rows at once. `purge` removes them from the file for good, with their files, receipts and events, at most once a minute per chat. It rewrites the file beside itself and renames it into place. `history`, `chats` and the 5-minute `sweep` call it.

## Over the network

Peer to peer, over Newbound's encrypted peer link:

- `peerchat.version`: no parameters, returns 2.
- `peerchat.inbox` with `{id, item}`: messages and events.
- `peerchat.receive` with `{id, text, time}`: plain text to an older Peerchat.
- `peerchat.pull` with `{fid}`, then a peer stream with the file's bytes.

What goes to the other device: the message rows, the events, the timer, clear requests, and a background you suggest (sent as a message with `kind: "bg"`). What stays on this device: `MESSAGE` events, unread counts, mute, your background choice, stickers you haven't sent, exports, browser settings and alerts.

No outside server is used.

## Security

- The library's readers are `["peerchat"]`. Every command except `version`, `inbox`, `receive` and `pull` has empty readers, so only admins can call it. Only an admin can use the page.
- `version`, `inbox`, `receive` and `pull` list `peerchat`, so a peer in the `admin` or `peerchat` group on the receiving device can call them. Any other peer is refused by the access check, and its messages stay pending on the sender.
- `inbox`, `receive` and `pull` take the sender from the authenticated connection (`nn_session.username`), never from the message, and refuse a session whose user isn't a 36-character peer ID.
- `pull` serves only files in the caller's own chat folder, `media/<caller>/`. A peer can't read another chat's files.
- Every peer ID is checked by `valid` (36 characters, hex digits and `-`), and every `fid`, `uid` and `sid` by `valid_fid` (letters, digits and `-`, 64 at most), before they become file names.
- `clean_ents` and `clean_file` rebuild formatting and file descriptors from known fields only. Links are `https`, `http` or `mailto`.
- `media` serves images (not SVG), audio and video inline. Every other type is served as `application/octet-stream` with `Content-Disposition: attachment`, so no received file can run as a page of this device. All file responses send `X-Content-Type-Options: nosniff`.
- The page builds message text as text nodes, never as HTML.
- `MESSAGE` carries only `{peer}`. A page reads messages through the admin-only `history`.
- The alert's link is `../peerchat/index.html#<peer>`. A link with a peer ID in the hash only opens that conversation.
- Delete, clear and the timer ask the other device to remove its copy. A modified Peerchat can ignore the request.

## Settings

| Setting | Where | Default | Changes |
|---|---|---|---|
| `peerchat.message` (**New messages** in **Alert settings**, under the bell) | Newbound Alerts | on | Raises an alert for each new incoming message |
| **Alerts for this chat** (`mute`) | `peerchat_state`, this device | on (0) | `-1` mutes until turned back on; a time in ms mutes until then |
| **Chat background** (`bg`) | `peerchat_state`, this device | none | `""`, `dots`, `dusk`, `lake`, `pine` or `photo` |
| **Disappearing messages** (`ttl`) | `peerchat_state`, both devices | off (0) | Seconds before new messages are removed |
| **Enter sends the message** | browser | on | Off: Ctrl+Enter sends, Enter adds a line |
| **When I choose a photo, suggest it to *name* too** | browser | on | Sends a chosen background photo to the peer as well |

## Limits and edge cases

| What | Value | Where it's set |
|---|---|---|
| Message text | 1 to 16,000 bytes (a file message's caption can be empty) | `MAX_TEXT` in `flush` |
| Message or event `id` accepted by `inbox` and `receive` | 64 bytes | `inbox`, `receive` |
| One file | 2 GB | `MAX_FILE` in `flush`; the page checks first |
| Upload chunk | 4 MB | control JS |
| Stream piece | 16,000 bytes | `pull` |
| Download stall | 30 s with no data | `download` |
| Automatic download | 20 MB, kinds `photo voice round bg sticker` | `inbox` |
| Background photo | 20 MB | `bg_photo`; the page checks first |
| Sticker | 1 MB, PNG, WebP, GIF or JPEG; 200 at most | `sticker_add` |
| Voice message | 15 minutes | control JS |
| Video message | 60 seconds | control JS |
| Formatting entities per message | 200 | `clean_ents` |
| Timer | 60 s to 1 year, or off | `valid_ttl` |
| Rows returned by `history` | 500, newest | `history` |
| Search | 2 characters minimum, 200 results | `search` |
| Messages per `delete` call | 500 | `delete` |
| Zip export | 4 GB and 65,535 files, stored without compression | `write_zip` |
| List preview | 120 characters | `touch`, `refresh_last` |
| Page poll | 15 s | control JS |
| Alert claim refresh | 2 s | control JS |
| One pane at a time | 640 px wide or less | control CSS |
| Wait for a peer's reply | 120 s, then the link is closed for reconnect | `peer.service.exec` (core) |
| Alert title and body | 80 and 200 characters | core Alerts |
| Alerts per app | 30 a minute; the rest are dropped | core Alerts |

- One-to-one only. No groups.
- `messages()` reads the whole file. `history`, every incoming row (for the duplicate check), `find_msg` and every delivery pass do that. Files only shrink when expired rows are purged or the chat is cleared.
- A peer that doesn't answer delays later messages to that peer for up to 120 s per attempt.
- If a row is posted while a delivery run to the same peer is finishing, its own `deliver` returns at once because the peer is busy. The row stays pending until the next row or `CONNECT`.
- The page doesn't show why a message is pending.
- `peer_version` remembers a version until the peer's next `CONNECT`. If the peer updates Peerchat without reconnecting, a version 1 answer stays in memory until then.
- Seeking in a video before it has loaded needs the core's byte-range support for file responses. Without it, the browser can only seek in what it has.
- **Open in Peers** opens `../peer/index.html#peer=<uuid>` in a new tab. A Peers app without deep links ignores the hash.
- **Call** and **Video call** appear when `../calls/index.html` answers a `HEAD` request. They open `../calls/index.html#call=<peer>&kind=audio|video`.
- **Search in this chat** searches the latest 500 messages the page has. **Search all chats** searches every file on disk.
- The **Media**, **Files** and **Links** tabs list every file message, downloaded or not. The .zip export holds only files that are on this device; its `chat.txt` lists the others as "file not on this device".
- With the websocket down, the poll reloads the thread only when the open peer has unread rows. The ✓ on a sent message then waits until the conversation is opened again.
- A conversation left open in a hidden tab is marked read as each message arrives, so its unread count stays at 0.
- `chats` lists only current peers. Removing a peer hides its conversation. The files stay.
- If `#<peer>` names a device that isn't a current peer, the conversation opens with an empty header.
- On a Newbound without Alerts, `app NOTIFY` has no handler and nothing appears.

## Feature checks

Setup for every check unless it says otherwise: two Newbound instances, A and B, connected as peers, both with this Peerchat, each giving the other the `peerchat` group, signed in as admin on both. "Older Peerchat" means version 1, from before this release. Peerchat has no automated tests.

| ID | Steps | Expected | Test |
|---|---|---|---|
| `CHAT-01` | Open Peerchat on A; stop B | B is listed with a green dot, then without it | *none* |
| `CHAT-02` | Send 3 messages from B; open Peerchat on A | B's row shows the last message, its time and badge 3. After A replies, the row shows "You:" | *none* |
| `CHAT-03` | Connect a third peer C with no messages | B (with messages) is first; C follows, online peers before offline ones, then by name | *none* |
| `CHAT-04` | Look at rows with messages from today, yesterday and older | Time of day, "Yesterday", the date | *none* |
| `CHAT-05` | Open Peerchat on an instance with no peers | "No peers yet. Connect to one in the Peers app." with a **Peers** link | *none* |
| `CHAT-06` | Click B on A; then stop B | Header shows B's name and "online", then "offline · messages wait until they connect" | *none* |
| `CHAT-07` | Type a line, Shift+Enter, a second line, Enter | One message with two lines; the send button shows only while the box has text | *none* |
| `CHAT-08` | Send "  hi  " | Stored and shown as "hi" | *none* |
| `CHAT-09` | Send a message to B | A clock, then ✓ when B has it | *none* |
| `CHAT-10` | Send one message of 9,000 "é" characters (18,000 bytes) | "That message could not be saved" with "message too long"; the text is back in the box | *none* |
| `CHAT-11` | Open a peer with no conversation | "No messages yet. Say hello." | *none* |
| `CHAT-12` | Open a conversation with messages on several days | Day labels **Today**, **Yesterday**, the date; times as hh:mm | *none* |
| `CHAT-13` | Stop B; send 2 messages from A; start B | Both show a clock, then ✓ after B connects | *none* |
| `CHAT-14` | Remove `peerchat` from A on B; send 2 messages from A; give `peerchat` back; send a third | The first 2 arrive before the third, in order | *none* |
| `CHAT-15` | Call B's `inbox` twice from A with the same `id` | One row on B; both calls return `OK` | *none* |
| `CHAT-16` | On B, remove `peerchat` and `admin` from A; send from A | A's message keeps its clock; nothing appears on B | *none* |
| `CHAT-17` | Open Peerchat on B; send from A | The message appears on B without a reload | *none* |
| `CHAT-18` | On B, open the conversation with unread messages | The badge clears; `chats` reports unread 0 | *none* |
| `CHAT-19` | Have more than 500 messages in one conversation | The thread shows the newest 500 | *none* |
| `CHAT-20` | Send messages; restart A | Conversation and unread counts are unchanged | *none* |
| `CHAT-21` | On B, open another app with ⌂; send from A. Then hide B's browser and send again | A pop-up with A's name and the text; then a system notification | *none* |
| `CHAT-22` | Click the alert | Peerchat opens at A's conversation | *none* |
| `CHAT-23` | On B, open A's conversation in a visible tab; send from A | No pop-up or notification for it | *none* |
| `CHAT-24` | On B, turn off **New messages** in **Alert settings** (under the bell); send from A | No alert; the message still arrives | *none* |
| `CHAT-25` | Open Peerchat at 390 px wide; click a peer; press ‹ | One pane at a time; ‹ returns to the list | *none* |
| `CHAT-26` | Open `/peerchat/index.html#<B's id>` | B's conversation opens; nothing is sent | *none* |
| `CHAT-27` | Press ⌂; then sign out and open Peerchat | Applications opens; then the sign-in page | *none* |
| `CHAT-28` | On A, select a word and try each button of the formatting bar; send | B shows each format; hovering a button shows its shortcut | *none* |
| `CHAT-29` | Send a spoiler from A | Hidden on B until clicked | *none* |
| `CHAT-30` | Send a **Date** from A; set B's time zone to a different one | B shows the same moment in its own time zone | *none* |
| `CHAT-31` | Copy bold text from another page; paste it in the box | It arrives as plain text | *none* |
| `CHAT-62` | Select text, press **Date**, type `24 dec` and `6pm`, press ↑ in the time, then **Add date**; then type `31 feb` | The text becomes 24 Dec, 19:00; `31 feb` gets a red outline and nothing is added | *none* |
| `CHAT-32` | Right-click a message; click its ⌄; tap it in touch emulation | The message menu opens each time | *none* |
| `CHAT-33` | **Reply** to one of B's messages from A; click the quote on B | B's message is quoted; clicking the quote highlights the original | *none* |
| `CHAT-34` | On A, press ↑ in an empty box, change the text, send | The last text message changes on both A and B, marked "edited" | *none* |
| `CHAT-35` | On A, react 👍 to a message, then ❤️, then click ❤️ again; double-click another message | One reaction at a time, then none; the double-click adds 👍 | *none* |
| `CHAT-36` | **Delete for me** one message; **Delete for me and ask B to delete it** a photo | The first goes from A only; the second and its file go from both | *none* |
| `CHAT-37` | Send a photo with 📎, a file by dropping it, and a pasted picture; add a caption to one | All arrive on B; the caption shows under its file | *none* |
| `CHAT-38` | Send a 500 MB file; click ✕ halfway | The progress shows, then the upload is gone; nothing reaches B | *none* |
| `CHAT-39` | From A, send a 2 MB photo, a 30 MB photo, a 5 MB video and a voice message | On B, the 2 MB photo and the voice message download by themselves; the others wait for a click | *none* |
| `CHAT-40` | On A, **Delete file from this device** on a photo B hasn't downloaded; click it on B | B shows "download failed" with the reason; clicking tries again | *none* |
| `CHAT-41` | On B, **Delete file from this device** on a downloaded photo | The message stays; the photo can be downloaded again | *none* |
| `CHAT-42` | On A (https or the device itself), hold the record button 3 s, let go; then hold and press Esc | A voice message arrives on B; the second one is never sent | *none* |
| `CHAT-43` | Click the record button once; hold it 3 s | It switches to video; a round video message arrives on B | *none* |
| `CHAT-44` | Hold the record button in video mode for over 60 s | Recording stops and sends at 60 s | *none* |
| `CHAT-45` | Open Peerchat over plain `http` from another device; press the record button | "Recording needs a secure page (https or this device itself)…" | *none* |
| `CHAT-46` | Add a sticker on A; send it to B | B gets it as a sticker; B's own **Stickers** tab is unchanged | *none* |
| `CHAT-47` | Add a 2 MB PNG as a sticker; add a photo from the chat with **Add to stickers**; right-click a sticker | The 2 MB picture is refused; the photo is added; the right-click takes it out at once and shows "Sticker removed." with **Undo**; Undo puts it back in its place; with no Undo it is gone from the device after 5 s, or when the page closes sooner | *none* |
| `CHAT-48` | Press /; type one letter, then a word from a message in another chat | Nothing for one letter; the word finds the message; clicking opens it | *none* |
| `CHAT-49` | Search a word that is in a text message and a file name; switch the filters | **All** shows both; **Files** shows only the file | *none* |
| `CHAT-50` | In a chat, press the magnifier and search a word used 3 times | "3 of 3"; the arrows step through them | *none* |
| `CHAT-51` | Open **Chat info** in a chat with photos, files and links | **Media**, **Files** and **Links** list them with counts | *none* |
| `CHAT-52` | On B, choose **Mute for 1 hour** for A; send from A | No alert; the message and badge still appear; the list shows the muted bell | *none* |
| `CHAT-53` | On A, pick **Dusk** | A's background changes; B's doesn't | *none* |
| `CHAT-54` | On A, choose a photo with the suggest box checked; on B, press **Use it** | B sees the suggestion card; after **Use it**, B shows the photo | *none* |
| `CHAT-55` | Set **Disappearing messages** to **1 day** on A; then call `set_ttl(B, 60)` on A, send a message and wait 2 minutes | A line says who set the timer, on both; the last message is gone from both | *none* |
| `CHAT-56` | Export **Text only (.txt)** and **With media (.zip)** | The .txt lists every message; the .zip has `chat.txt` and every downloaded file in `media` | *none* |
| `CHAT-57` | **Clear chat history** on A, type B's name, keep **Also ask** checked | Both chats are empty except a line saying A cleared the history | *none* |
| `CHAT-58` | Install Calls on A; open a chat; press **Call** | Calls opens in a new tab and rings B; without Calls, no call buttons | *none* |
| `CHAT-59` | Press **Open in Peers** | Peers opens in a new tab at B | *none* |
| `CHAT-60` | Put an older Peerchat on B; send formatted text, a reply and a file from A | B gets plain text and a note for the file; A's **Chat info** shows **Older Peerchat** | *none* |
| `CHAT-61` | With B on an older Peerchat, edit a message on A and send another | The new message arrives; the edit stays pending until B updates, then arrives | *none* |
