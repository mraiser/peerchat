# peerchat

Instant messaging between [Newbound](https://github.com/mraiser/newbound)
peers. A chat list on the left, a thread on the right, and nothing in
between but the peer network you already have: messages travel over
Newbound's encrypted peer connections, straight from your instance to
the other one. There is no server, no account and no relay of its own.

Docs: [user guide](docs/guide.md) · [how it works](docs/how-it-works.md).

## Install

Both ends of a conversation need peerchat installed.

1. Open the **Dev** app → shelf → **git import** and import
   `https://github.com/mraiser/peerchat` (or call `dev.github.import`
   with that URL). The platform clones the repo into
   `repositories/peerchat` and links `data/peerchat` into place.
2. Restart Newbound once. The first install adds the `peerchat`
   hot-reload crate to the build; later code updates hot-load without a
   restart.
3. Open `/peerchat/index.html` (activate the **peerchat** app in the app
   list if it is not there, or add `peerchat` to the `apps=` line of
   `config.properties`).

To update: `dev.github.update` with library `peerchat`. To uninstall:
`dev.github.remove`.

## Use

- The left pane lists every peer your instance knows: a sphere with an
  online dot, the last message, its time and an unread badge. Search all
  chats at the top (**/** jumps there); filter the results by media,
  files or links.
- Pick a peer and type. **Enter** sends, **Shift+Enter** adds a line
  (⚙ can switch that to **Ctrl+Enter**).
- Select text in the message box to format it: bold, italic, underline,
  strikethrough, quote, monospace, spoiler, link, date, or clear it.
  Shortcuts: Ctrl+B, Ctrl+I, Ctrl+U, Ctrl+Shift+X, Ctrl+Shift+M,
  Ctrl+Shift+P, Ctrl+K, Ctrl+Shift+N.
- 📎 sends photos, videos and files (up to 2 GB each); you can also drop
  them on the chat or paste a picture. Hold the mic to record a voice
  message; click it first to switch to a round video message.
- Stickers: the smiley button has a Stickers tab. Add any picture with
  +, or "Add to stickers" on a photo or sticker someone sent you; click
  one to send it. Your stickers live on your device only.
- Right-click a message (or the button beside it; on a phone, tap it)
  to react, reply, edit your own, copy, save or delete. Up arrow in an
  empty box edits your last message; double-click reacts with 👍.
- The chat bar has search in this chat, chat info, and call buttons
  when the Calls app is installed (they open Calls in a new tab and
  ring).
- Chat info: shared media, files and links; mute this chat; a
  background (presets or your own photo, which you can suggest to the
  other side); disappearing messages; export as text or as a zip with
  media; clear the history.
- A message you send shows a clock until the other instance
  acknowledges it, then a tick. If the peer is offline or does not have
  peerchat yet, the message stays pending and is delivered when that
  peer next connects (or when you next send to it).
- On a narrow screen the app shows one pane at a time.

## Who can message you

The peer-facing commands (`receive`, `inbox`, `pull`, `version`) are
open to peers in the `admin` or `peerchat` security group. To let a
non-admin peer chat with you, add `peerchat` to that peer's groups in
the Security app. The sender of a message is always the authenticated
peer connection it arrived on, never a field in the message.

## Where your messages live

Nothing conversational is stored in this repository or in the library.

- Each conversation is an append-only file,
  `runtime/peerchat/chats/<peer-uuid>.jsonl`: message rows, event rows
  (edit, delete, reaction, timer, clear) and receipt rows `{ack, time}`.
- Files are in `runtime/peerchat/media/<peer-uuid>/`, backgrounds in
  `runtime/peerchat/bg/`, your stickers in `runtime/peerchat/stickers/`,
  the last zip export in
  `runtime/peerchat/exports/`.
- Unread counts, last-message previews and this device's settings per
  chat (mute, background, timer) are one record, `peerchat_state`, in
  the runtime library.

Messages and files are plain on disk on both instances; back up or
delete the `runtime/peerchat` directory as you would any other private
file.

## How it works

One control, `peerchat.peerchat`.

**Messages.** `post` stores a message as pending and returns at once;
`deliver` (in `flush`) sends it in the background. A peer with
version 2 (it answers `version`) gets it through `inbox`, with
formatting, replies, edits, deletions, reactions and files. An older
peer gets plain text through `receive`, a note instead of a file, and
the events wait until it updates, without holding up messages. Both
sides fire a `peerchat` `MESSAGE` event so an open page updates without
polling. Formatting is a list of entities over the text, cleaned on
arrival, so a peer can never send markup.

**Files.** A message only describes a file `{fid, name, size, type,
kind}`. The receiving side pulls the bytes with the sender's `pull`,
which opens a peer stream (`peer.service.new_stream`) and writes the
file in 16000-byte pieces, apart from the text queue, so text never
waits for a file. Photos, voice and video messages up to 20 MB come
down by themselves; other files when you click.

| Command | What it does |
| --- | --- |
| `chats` | The chat list: every known peer with last message, time, unread count, version and this device's settings. |
| `history` | One conversation, oldest first (the latest 500), folded; marks it read. |
| `post`, `send` | Send a message (with formatting and a reply) / plain text. |
| `edit`, `delete`, `react` | Edit your own message; delete for you or also ask the peer; one reaction per person. |
| `upload`, `attach` | The page's file upload in chunks; turn it into a message. |
| `fetch`, `transfers`, `media`, `unfile` | Download a file from the peer; progress; serve a file to the page; delete a file from this device. |
| `search` | Every chat on this device, text and file names. |
| `export`, `export_zip`, `export_file` | Every message for a text export; a zip with media; download it. |
| `stickers`, `sticker_add`, `sticker_remove`, `sticker`, `send_sticker` | This device's stickers: list, add (from an upload, 1 MB at most), remove, serve, send a copy into a chat. |
| `chat_settings`, `bg_photo`, `bg` | Mute and background per chat (this device only); a photo background. |
| `set_ttl`, `sweep`, `clear` | Disappearing messages (both devices); remove expired ones every 5 minutes; clear a chat. |
| `inbox`, `receive`, `pull`, `version` | The doors other peers call (version 2, version 1, files, version check). |
| `flush` | Delivers pending rows to one peer; fired by the peer `CONNECT` event and by sending. |

## Limits

- One-to-one. No groups yet, so no polls.
- Message text is 1 to 16000 bytes; a file up to 2 GB; a zip export up
  to 4 GB.
- "Delete for everyone", disappearing messages and clearing the other
  side are requests the other Peerchat honours. Nothing can undo a copy
  or screenshot already made.
- Recording voice and video messages needs a secure page (https, or the
  device itself); plain http over the network cannot record.
- Jumping ahead in a long video before it has loaded needs a Newbound
  that answers range requests (mraiser/newbound#91). On an older
  Newbound the video plays from the start.
- Delivery waits on the other instance's answer without a timeout, so a
  peer that hangs holds up later messages to that same peer until it
  answers or reconnects.
- A message sent at the exact moment a delivery run to the same peer is
  finishing can stay pending until the next send or reconnect.
