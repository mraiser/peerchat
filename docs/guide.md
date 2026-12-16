# Peerchat

Peerchat lets you send text messages between devices that run Newbound: two of your own, or yours and a friend's.

## What it's for

Peerchat works like a messaging app, but there's no chat server and no account. A message goes from your device straight to the other device, over the encrypted peer connection they already have. If the other device is offline, the message waits on your device and is sent when that device connects again.

Your conversations are saved only on the two devices in the conversation. Nobody sits in the middle.

## Before you start

- Peerchat has to be installed on both devices.
- The two devices need to be peers, connected in the **Peers** app. (A peer is another device running Newbound that yours is connected to.)
- You need to be signed in as an admin on your device.
- The other device has to allow messages from you: your device needs the `admin` or `peerchat` group on their device, in their **Security** app. Messages to a device that doesn't allow you yet stay waiting.

To install Peerchat, open the **Development** app, choose **git import** and import `https://github.com/mraiser/peerchat`. Restart Newbound once. Later updates load without a restart.

## How to use it

### Send a message

1. Open **Peerchat**. The list on the left shows your peers.
2. Click a peer. The conversation opens on the right.
3. Type your message in the **Message** box.
4. Press Enter or **Send**. To start a new line instead, press Shift+Enter.

Your message appears at once with "· waiting" next to its time. When the other device confirms that it has the message, "· waiting" changes to ✓.

### Send to a peer that's offline

The conversation header says "offline - messages wait until they connect". You can still send. Each message stays waiting on your device. Peerchat tries again when that peer connects again, and each time you send that peer another message. The waiting messages are sent in the order you wrote them.

### Read your messages

The chat list shows each peer's last message, its time, and a badge with the number of unread messages. A new message appears in the list and in the open conversation without reloading the page.

Opening a conversation marks it as read and clears the badge.

### Get alerts for new messages

When a message arrives, Newbound shows an alert with the sender's name and the message. It appears on any open Newbound page that has the ⌂ home button. When you can't see Newbound (it's minimized or behind other windows), you get a system notification instead. Click the alert to open the conversation.

There's no alert for the conversation you have open on screen.

To turn these alerts off, open Settings → Alerts and turn off **New messages**.

### Allow a peer to message you

1. Open the **Security** app.
2. Click the peer under **Connected devices**.
3. Under **Groups**, check `peerchat`. If it isn't listed, type `peerchat` in **New group**.
4. Press **Save**.

A peer in the `admin` group on your device can always message you.

## Features

The chat list

- `CHAT-01` The chat list shows every peer this device knows, with a green dot when the peer is online and a gray dot when it isn't.
- `CHAT-02` Each row shows the peer's name, the last message, its time and a badge with the number of unread messages. Above 99 the badge shows **99+**.
- `CHAT-03` Peers with the newest messages are at the top. Peers with no messages come after them, online peers first, then by name.
- `CHAT-04` The time in the list is the time of day for today's messages, "Yesterday", or the date.
- `CHAT-05` With no peers, the list says "No peers yet. Connect to one in the Peers app." with a link to **Peers**.

Sending

- `CHAT-06` Clicking a peer opens the conversation. The header shows the peer's name and "online" or "offline - messages wait until they connect".
- `CHAT-07` Enter sends the message, and Shift+Enter starts a new line. **Send** stays disabled while the box is empty.
- `CHAT-08` Peerchat removes spaces and empty lines at the start and end of a message. A message can be up to 16,000 bytes.
- `CHAT-09` A message you sent shows "· waiting" until the other device confirms it, then ✓.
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
- `CHAT-24` Settings → Alerts → **New messages** turns the alerts on or off. It's on by default.

Everywhere else

- `CHAT-25` On a narrow screen, like a phone, Peerchat shows one pane at a time. The ‹ button (**Back to chats**) returns to the list.
- `CHAT-26` A link to `/peerchat/index.html#<peer ID>` opens that conversation. It never sends anything.
- `CHAT-27` The ⌂ button opens the Applications home screen. If you're signed out, Peerchat takes you to the sign-in page.

## Your data

- Peerchat never uses an outside server. A message goes directly from your device to the other device.
- Each conversation is saved on both devices, in `runtime/peerchat/chats/<peer ID>.jsonl` in the Newbound folder.
- **Messages are saved as plain text.** Anyone who can read the Newbound folder can read them. Back up or delete the `chats` folder as you would any other private file.
- Peerchat keeps every message. It has no setting that deletes old ones.

## What it doesn't do yet

- Text only, between two devices. No group chats, files, pictures, editing or deleting messages.
- There's no button to delete a conversation. To remove one, delete its file in `runtime/peerchat/chats/`.
- A waiting message doesn't say why it's waiting. The reason can be that the peer is offline, doesn't have Peerchat, or doesn't allow you.
- A message you receive shows the time it arrived on your device, not the time it was written.
- The **Message** box counts characters, but the 16,000 limit is in bytes. A long message with accents or other non-English letters can be refused as too long. Peerchat then returns the text to the box.
- Only an admin on the device can use Peerchat.
- If you remove a peer, its conversation disappears from the list. Its file stays on disk.
- On a Newbound version without Alerts, no alert appears.

## If something goes wrong

| What you see | What to do |
|---|---|
| "No peers yet." | Connect to another device in the **Peers** app first. |
| A message stays "· waiting" | Check that the peer is online, that it has Peerchat, and that it gives your device the `peerchat` or `admin` group. Then send another message, or wait until the peer connects again. |
| "That message could not be saved", and the reason says "message too long" | Make the message shorter. |
| No alert for a new message | Check Settings → Alerts → **New messages**. There's no alert for the conversation you have open. |
| ✓ doesn't appear, but the other side has the message | Click another peer, then click this peer again, or reload the page. |
| You're sent to the sign-in page | Sign in as an admin on this device. |
