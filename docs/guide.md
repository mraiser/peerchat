# Peerchat

Peerchat is a messaging app for devices that run Newbound: two of your own, or yours and a friend's.

## TL;DR

- A chat list on the left, the conversation on the right. Messages go straight from your device to the other device. There's no chat server.
- Format text, reply, edit, react and delete. Send photos, videos, files up to 2 GB, voice messages, round video messages and stickers.
- Search every chat, find a message in one chat, mute a chat, pick a background, export a chat, or let messages disappear.
- Both devices need Peerchat. A device with an older Peerchat still gets your messages, as plain text.

## What it's for

Peerchat works like the messaging app on your phone, but no company runs it. A message goes from your device straight to the other device, over the encrypted peer connection they already have. If the other device is offline, the message waits on your device and is sent when that device connects again.

Your conversations and files are saved only on the two devices in the conversation.

## Before you start

- Peerchat has to be installed on both devices.
- The two devices need to be peers, connected in the **Peers** app. (A peer is another device running Newbound that yours is connected to.)
- You need to be signed in as an admin on your device.
- The other device has to allow messages from you: your device needs the `admin` or `peerchat` group on their device, in their **Security** app. Messages to a device that doesn't allow you yet stay waiting.
- Voice and video messages need a microphone or camera, and a secure page: `https`, or Newbound opened on the device itself.

To install Peerchat, open the **Development** app, press **⎇ git** at the top, then **⇩ import from git**, and import `https://github.com/mraiser/peerchat`. Restart Newbound once. Later updates load without a restart.

## How to use it

### Send a message

1. Open **Peerchat**. The list on the left shows your peers.
2. Click a peer. The conversation opens on the right.
3. Type in the **Message** box.
4. Press Enter, or the send button that appears once you type. To start a new line, press Shift+Enter.

Your message appears at once with a clock next to its time. When the other device confirms that it has the message, the clock changes to ✓.

To swap the keys, open ⚙ **Peerchat settings** in the header and turn off **Enter sends the message**. Then Ctrl+Enter sends and Enter starts a new line. This setting is kept in this browser only.

### Format your text

Select text in the **Message** box. A formatting bar appears above it.

| Button | Shortcut | Does |
|---|---|---|
| **B** | Ctrl+B | Bold |
| *I* | Ctrl+I | Italic |
| U | Ctrl+U | Underline |
| S | Ctrl+Shift+X | Strikethrough |
| **Quote** | | Shows the text as a quote |
| **Monospace** | Ctrl+Shift+M | Fixed-width text, for code |
| **Spoiler** | Ctrl+Shift+P | Hides the text until the reader clicks it |
| **Link** | Ctrl+K | Turns the text into a link. Type the address and press **Add link** |
| **Date** | | Turns the text into a date and time. Type them and press **Add date**. Each reader sees it in their own time zone |
| **Clear formatting** | Ctrl+Shift+N | Removes all formatting from the selection |

On a Mac, use Cmd instead of Ctrl. Links can start with `https://`, `http://` or `mailto:`. Pasted text arrives without its formatting.

**Date** has two fields:

- **Date:** `2026-12-18`, `18.12.2026`, `18.12`, `18 dec`, `dec 18 2026`, `today` or `tomorrow`. Month names work in English or your browser's language. Without a year, it's the next one to come.
- **Time:** `18`, `18:30`, `1830`, `6pm` or `6:30 pm`.
- ↑ and ↓ move the date by a day and the time by an hour. A field Peerchat can't read gets a red outline.

### Reply, edit, react and delete

Right-click a message, or click the ⌄ beside it. On a touch screen, tap the message. The menu has:

- A row of reactions: 👍 ❤️ 😂 😮 😢 🙏, and ⌄ **More reactions** for any emoji.
- **Reply**: your next message quotes this one. Click the quote to jump to the original.
- **Edit**: only on your own text messages.
- **Copy text**.
- **Add to stickers**: on a photo or a sticker.
- **Save file** and **Delete file from this device**: on a message with a file.
- **Delete…**

Shortcuts:

- Press ↑ in an empty **Message** box to edit your last text message.
- Double-click a message to react with 👍. Double-click again to take it back.
- Press Esc to cancel a reply or an edit.

Each person has one reaction per message. Choose a new one to replace it, or click yours again to take it back. An edited message shows "edited".

**Delete…** offers two choices:

- **Delete for me** removes the message from this device only.
- **Delete for me and ask *name* to delete it** also asks the other device to remove it. This works on their messages too.

Deleting a message also deletes its file.

### Send photos, videos and files

1. Press 📎 and choose **Photo or video** or **File**. You can also drop files on the conversation, or paste a picture into the **Message** box.
2. Add a caption if you want one.
3. Send.

Each file can be up to 2 GB. While it uploads, the message shows its progress. Click ✕ on it to cancel.

When someone sends you a file, only its name, size and type arrive with the message. Your device then downloads the file from theirs:

- Photos, voice messages, video messages, stickers and suggested backgrounds of 20 MB or less download by themselves.
- Videos, other files and anything over 20 MB wait until you click them.

Click a photo or video to see it full size. **Save** stores a copy where your browser saves downloads. **Delete file from this device** frees the space and keeps the message. You can download the file again later, as long as the other device still has it.

### Record a voice or video message

The button at the right of the **Message** box records. It shows a microphone for voice messages and a circle for video messages.

1. Hold the button and speak. A timer and a sound wave appear.
2. Let go to send. Press Esc to cancel.

Click the button once, without holding it, to switch between voice and video. A voice message can be up to 15 minutes long. A video message can be up to 60 seconds, then it sends by itself. If you let go in under a second, nothing is sent.

### Send a sticker

1. Press the smiley (**Emoji**) button and open the **Stickers** tab.
2. Click a sticker to send it.

To add a sticker, press **+** and pick a PNG, JPEG, WebP or GIF picture of 1 MB or less. Or choose **Add to stickers** on a photo or sticker someone sent you. Right-click a sticker to remove it; the note that pops up has **Undo** for 5 seconds.

Your stickers are kept on your device only. When you send one, the other person gets a copy in the chat, and can add it to their own stickers.

### Find a message

- **Search all chats** is at the top of the chat list. Press / to jump there. Type at least 2 letters. It finds chat names, message text and file names in every chat on this device. **All**, **Media**, **Files** and **Links** filter the results. Click a result to open the message.
- **Search in this chat** is the magnifier in the conversation's top bar. The arrows step to older and newer matches. It searches the text of the latest 500 messages.

### Mute a chat

1. Open **Chat info**: click the peer's name at the top of the conversation.
2. Click **Alerts for this chat**.
3. Choose **Mute for 1 hour**, **Mute for 8 hours**, **Mute for 1 day** or **Mute until I turn it back on**. Choose **On** to unmute.

A muted chat gets no pop-ups or notifications. Its messages still arrive, and the unread badge still counts them.

To turn off message alerts for all chats, open the bell, then ⚙ **Alert settings**, and turn off **New messages**. ⚙ **Peerchat settings** has a link there: **Alerts for all apps** opens **Alert settings** under the bell, on this page.

### Change the background

1. Open **Chat info**.
2. Under **Chat background**, pick **None**, **Dots**, **Dusk**, **Lake** or **Pine**. Or press **+** to choose a photo of 20 MB or less.

The background is for this device only. When **When I choose a photo, suggest it to *name* too** is checked, your photo is also sent to them. They see "*name* suggested a chat background." with **Use it** and **No thanks**.

### Let messages disappear

1. Open **Chat info**.
2. Under **Disappearing messages**, choose **1 day**, **1 week** or **1 month**. Choose **Off** to stop.

The timer applies to both devices and to new messages only. A line in the conversation says who set it. Each message shows the time it has left and is removed, with its file, when the time is up. The time counts from when the message reached each device.

### Export a chat

1. Open **Chat info**.
2. Under **Export**, choose **Text only (.txt)** or **With media (.zip)**.

The text file lists every message with its date, time and sender. The .zip holds the same list as `chat.txt`, plus every photo, video and file from this chat that is on this device, in a `media` folder.

### Clear the history

1. Open **Chat info**.
2. Under **Danger zone**, press **Clear chat history**.
3. Type the chat's name to confirm.
4. Leave **Also ask *name*'s device to clear its copy** checked to clear both devices. Uncheck it to clear only yours.
5. Press **Clear history**.

This deletes every message and file in this chat on this device. It can't be undone.

### Call or open in Peers

The conversation's top bar and **Chat info** have **Call** and **Video call** when the Calls app is installed on this device. They open Calls in a new tab and ring the peer. If your browser blocks the new tab, allow pop-ups for Peerchat and try again.

**Open in Peers**, in **Chat info**, opens the Peers app in a new tab at this peer.

### Send to a peer that's offline

The conversation header says "offline · messages wait until they connect". You can still send. Each message waits on your device. Peerchat tries again when that peer connects, and each time you send that peer another message. Waiting messages are sent in the order you wrote them.

### Chat with an older Peerchat

If the other device has an older Peerchat, **Chat info** says so under **Older Peerchat**. You can still chat:

- They see your messages as plain text, without formatting or the quoted reply.
- A file arrives as a note with its name and size, asking them to update Peerchat. A sticker arrives as a note too.
- Edits, deletions, reactions, the disappearing-messages timer and clear requests wait on your device. They are sent when the other device updates.

### Read your messages

The chat list shows each peer's last message, its time, and a badge with the number of unread messages. A new message appears in the list and in the open conversation without reloading the page. Opening a conversation marks it as read.

### Get alerts for new messages

When a message arrives, Newbound shows an alert with the sender's name and the message. It appears on any open Newbound page that has the ⌂ home button. When you can't see Newbound (it's minimized or behind other windows), you get a system notification instead. Click the alert to open the conversation.

There's no alert for the conversation you have open on screen, or for a muted chat.

### Allow a peer to message you

1. Open the **Security** app.
2. Click the peer under **Connected devices**.
3. Under **Groups**, check `peerchat`. If it isn't listed, type `peerchat` in **New group**.
4. Press **Save**.

A peer in the `admin` group on your device can always message you.

## Features

The chat list

- `CHAT-01` The chat list shows every peer this device knows. A peer that's online has a green dot on its sphere.
- `CHAT-02` Each row shows the peer's name, the last message ("You:" before your own), its time and a badge with the number of unread messages. Above 99 the badge shows **99+**.
- `CHAT-03` Peers with the newest messages are at the top. Peers with no messages come after them, online peers first, then by name.
- `CHAT-04` The time in the list is the time of day for today's messages, "Yesterday", or the date.
- `CHAT-05` With no peers, the list says "No peers yet. Connect to one in the Peers app." with a link to **Peers**.

Sending

- `CHAT-06` Clicking a peer opens the conversation. The header shows the peer's name and "online" or "offline · messages wait until they connect".
- `CHAT-07` Enter sends the message, and Shift+Enter starts a new line. The send button appears only when the box has text. Otherwise the record button is there.
- `CHAT-08` Peerchat removes spaces and empty lines at the start and end of a message. A message can be up to 16,000 bytes.
- `CHAT-09` A message you sent shows a clock until the other device confirms it, then ✓.
- `CHAT-10` If your device can't save a message, Peerchat shows "That message could not be saved:" with the reason, and returns the text to the box.
- `CHAT-11` An empty conversation says "No messages yet. Say hello."
- `CHAT-12` Messages are grouped under a day label (**Today**, **Yesterday** or the date), and each shows its time in 24-hour format.

Offline delivery

- `CHAT-13` A message to a peer that's offline, or that doesn't have Peerchat yet, stays waiting. Peerchat sends it when that peer connects, or when you send that peer another message.
- `CHAT-14` Waiting messages are sent oldest first. If one fails, the ones after it wait too, so they always arrive in order.
- `CHAT-15` A message that arrives twice, because the sender tried again, is saved only once.
- `CHAT-16` Only peers in the `admin` or `peerchat` group on your device can send you messages.

Receiving

- `CHAT-17` A new message appears in the chat list and in the open conversation without reloading the page.
- `CHAT-18` Opening a conversation marks it as read and clears its badge.
- `CHAT-19` A conversation shows its latest 500 messages.
- `CHAT-20` Conversations and unread counts are kept when Newbound restarts.

Alerts

- `CHAT-21` A new message raises an alert with the sender's name and the message, on any open Newbound page with ⌂, or as a system notification when you can't see Newbound.
- `CHAT-22` Clicking the alert opens Peerchat at that conversation.
- `CHAT-23` No alert appears for the conversation that's open in a tab you can see.
- `CHAT-24` **New messages** in **Alert settings** (under the bell) turns the alerts on or off. It's on by default.

Everywhere else

- `CHAT-25` On a narrow screen, like a phone, Peerchat shows one pane at a time. The header's path is the way back: **Peerchat** returns to the list, and with **Chat info** open, the chat's name returns to the chat.
- `CHAT-26` A link to `/peerchat/index.html#<peer ID>` opens that conversation. It never sends anything.
- `CHAT-27` The ⌂ button opens the Applications home screen. If you're signed out, Peerchat takes you to the sign-in page.

Formatting

- `CHAT-28` Selecting text in the **Message** box shows a formatting bar: bold, italic, underline, strikethrough, **Quote**, **Monospace**, **Spoiler**, **Link**, **Date** and **Clear formatting**. Each button's tooltip shows its shortcut.
- `CHAT-29` A spoiler stays hidden until the reader clicks it.
- `CHAT-30` A date shows in the reader's own time zone.
- `CHAT-31` Pasted text arrives as plain text.
- `CHAT-62` The **Date** fields take a typed date (`2026-12-18`, `18 dec`, `tomorrow`) and time (`18:30`, `6pm`); ↑ ↓ step a day or an hour; a field that can't be read gets a red outline.

Reply, edit, react, delete

- `CHAT-32` Right-clicking a message, clicking its ⌄, or tapping it on a touch screen opens the message menu.
- `CHAT-33` **Reply** quotes a message above yours. Clicking the quote jumps to the original.
- `CHAT-34` **Edit** changes your own text message on both devices. It then shows "edited". ↑ in an empty box edits your last text message.
- `CHAT-35` Each person has one reaction per message. Clicking it again takes it back. Double-clicking a message reacts with 👍.
- `CHAT-36` **Delete for me** removes a message from this device only. **Delete for me and ask *name* to delete it** removes it from both. Its file goes with it.

Files

- `CHAT-37` 📎, dropping files on the conversation, or pasting a picture sends photos, videos and files of up to 2 GB each, with an optional caption.
- `CHAT-38` An upload shows its progress, and ✕ cancels it.
- `CHAT-39` Photos, voice messages, video messages, stickers and suggested backgrounds of 20 MB or less download by themselves. Videos, other files and anything larger download when you click them.
- `CHAT-40` A failed download says why, and clicking it tries again.
- `CHAT-41` **Delete file from this device** removes the file and keeps the message.

Voice and video messages

- `CHAT-42` Holding the record button records a voice message. Letting go sends it. Esc cancels.
- `CHAT-43` Clicking the record button switches between voice and video messages. A video message is round.
- `CHAT-44` A voice message stops at 15 minutes and a video message at 60 seconds.
- `CHAT-45` On a page that isn't secure, pressing the record button says recording needs `https` or the device itself.

Stickers

- `CHAT-46` The **Stickers** tab of the **Emoji** button lists this device's stickers. Clicking one sends it.
- `CHAT-47` **+** adds a PNG, JPEG, WebP or GIF picture of 1 MB or less. **Add to stickers** adds a photo or sticker from a chat. Right-clicking a sticker removes it, with **Undo** for 5 seconds.

Search

- `CHAT-48` **Search all chats** finds chat names, message text and file names in every chat on this device, from 2 letters. / jumps to it.
- `CHAT-49` **All**, **Media**, **Files** and **Links** filter the search results.
- `CHAT-50` **Search in this chat** finds text in the open conversation and steps through the matches.

Chat info

With **Show details** on, an ⓘ next to **Notifications**, **Chat background** and **Export** says what each does.

- `CHAT-51` **Chat info** shows the shared **Media**, **Files** and **Links** of the chat.
- `CHAT-52` **Alerts for this chat** mutes a chat for 1 hour, 8 hours, 1 day, or until you turn it back on. Messages still arrive.
- `CHAT-53` **Chat background** sets a preset or a photo for this chat, on this device only.
- `CHAT-54` A photo background can also be suggested to the other person, who sees **Use it** and **No thanks**.
- `CHAT-55` **Disappearing messages** removes new messages after 1 day, 1 week or 1 month, on both devices.
- `CHAT-56` **Text only (.txt)** exports every message. **With media (.zip)** also holds every file of the chat that is on this device.
- `CHAT-57` **Clear chat history** deletes every message and file of the chat on this device, after you type the chat's name. It can also ask the other device to clear its copy.
- `CHAT-58` **Call** and **Video call** open the Calls app in a new tab and ring the peer. They appear only when Calls is installed on this device.
- `CHAT-59` **Open in Peers** opens the Peers app in a new tab at this peer.

Older Peerchat

- `CHAT-60` A peer with an older Peerchat gets your messages as plain text, and a note instead of a file or sticker. **Chat info** says it has an older Peerchat.
- `CHAT-61` Edits, deletions, reactions, the timer and clear requests to an older Peerchat wait until it updates. They don't hold up messages.

## Your data

- Peerchat never uses an outside server. Messages and files go directly from your device to the other device.
- Each conversation is saved on both devices, in `runtime/peerchat/chats/<peer ID>.jsonl` in the Newbound folder. Files are in `runtime/peerchat/media/<peer ID>/`.
- Your stickers are in `runtime/peerchat/stickers/`, backgrounds in `runtime/peerchat/bg/`, and the last .zip export of each chat in `runtime/peerchat/exports/`.
- **Messages and files are saved as they are, without encryption.** Anyone who can read the Newbound folder can read them. Back up or delete the `runtime/peerchat` folder as you would any other private file.
- Mute, background and the Enter setting stay on this device. The disappearing-messages timer and a suggested background are sent to the other device.

## What it doesn't do yet

- Chats are between two devices. There are no group chats.
- "Delete for everyone", disappearing messages and clearing the other device are requests the other Peerchat carries out. Nothing can undo a copy or a screenshot someone already made.
- A waiting message doesn't say why it's waiting. The reason can be that the peer is offline, doesn't have Peerchat, or doesn't allow you.
- If the other device doesn't answer, later messages to it wait until it answers or connects again.
- A message sent at the exact moment an earlier delivery to the same peer ends can stay waiting until you send another message or the peer connects again.
- A message you receive shows the time it arrived on your device, not the time it was written.
- The 16,000 limit is in bytes. A long message with accents or non-English letters can be refused as too long. Peerchat then returns the text to the box.
- Recording doesn't work on a plain `http` page opened from another device.
- On an older Newbound, you can't jump ahead in a long video until that part has loaded.
- On an older Newbound, **Open in Peers** opens the Peers app but may not select the peer.
- **Search in this chat** looks at the latest 500 messages. For older ones, use **Search all chats** or the export.
- Only an admin on the device can use Peerchat.
- If you remove a peer, its conversation disappears from the list. Its files stay on disk.
- On a Newbound version without Alerts, no alert appears.

## If something goes wrong

| What you see | What to do |
|---|---|
| "No peers yet." | Connect to another device in the **Peers** app first. |
| A message keeps its clock | Check that the peer is online, that it has Peerchat, and that it gives your device the `peerchat` or `admin` group. Then send another message, or wait until the peer connects again. |
| "That message could not be saved", and the reason says "message too long" | Make the message shorter. |
| A file says "download failed" | Click it to try again. If the reason says the file isn't on that device any more, the sender no longer has it. |
| "Recording needs a secure page" | Open Newbound with `https`, or on the device itself. |
| "Peerchat may not use the microphone" (or camera) | Allow it in your browser's site settings and try again. |
| "Your browser blocked the Calls tab" | Allow pop-ups for Peerchat and press **Call** again. |
| "That message is older than the last 500; find it in the export." | Export the chat from **Chat info** and look there. |
| No alert for a new message | Check **New messages** in **Alert settings**, under the bell, and **Alerts for this chat** in **Chat info**. There's no alert for the conversation you have open. |
| ✓ doesn't appear, but the other side has the message | Click another peer, then click this peer again, or reload the page. |
| You're sent to the sign-in page | Sign in as an admin on this device. |
| "This app needs a newer Newbound on this device" | This Peerchat uses Newbound's shared look (kit version 5). Update Newbound in **Peers**, then open Peerchat again. |
