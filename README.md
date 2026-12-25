# Wormhole

**Version 1.0.1** · [What's new](#whats-new-in-v101)

A small, private messenger that runs entirely on **Cloudflare Pages + Workers KV**. There are no servers to manage, no database to provision and no build step: one static page, a handful of serverless functions, and one KV namespace.

| | |
|---|---|
| **Accounts** | Username + password. Every account also gets a random 8-digit ID that friends use to find you. |
| **Friends** | Send and accept friend requests by ID. |
| **Live chat** | Device to device over WebRTC ([Trystero](https://github.com/dmotz/trystero), signalled through public Nostr relays), with a KV fallback when a direct channel can't be opened. |
| **History** | Every message is also saved to KV, AES-GCM encrypted, so a new device or a reload gets the conversation back. |
| **Files** | Streamed peer to peer in encrypted 128 KB chunks. The receiver must accept each file. Only metadata is ever stored in KV. |
| **Voice messages** | Record up to 1 minute with a live waveform, review it, then send. Sent like a file (encrypted with your chosen method) and plays in the chat with a waveform player. |
| **Receipts, recall, clear** | Delivered and read ticks, a 10-minute message recall, and a per-account "clear conversation" that also clears the shared-files list. |
| **Typing indicator** | Live "typing…" status (can be turned off). |
| **Notifications** | Desktop notifications for new messages and file requests, with per-chat mute. |
| **Settings** | Theme, language, text size, compact mode, reduced motion, notification options, message options and the encryption method, all stored in the browser. |
| **Six languages** | English, 中文, Français, Русский, Español and العربية (the UN's official languages), with a right-to-left layout for Arabic. |

---

## What's new in v1.0.1

The big changes are a proper **settings dialog**, **six languages** and a choice between **AES-256 and AES-128**, plus fixes to clearing chats and to sidebar motion. Everything from v1.0.0 keeps working; see [Upgrading from v1.0.0](#upgrading-from-v100).

### New

- **Settings dialog.** A gear button in the sidebar footer replaces the old sun/moon theme toggle. It opens a dialog (sections on the left, options on the right) over a blurred app, and works on phones too. Choices are saved in the browser, and **Reset to defaults** restores everything.
  - **Appearance:** theme (Light / Dark / System, which follows the OS live), language, text size, compact messages, reduce motion.
  - **Notifications:** desktop notifications on/off, message preview, test alert, unread count in the tab title, and a list of muted chats with *Unmute*.
  - **Messages:** Enter sends (or Ctrl/⌘ + Enter), 12/24-hour time, read receipts, typing indicator.
  - **Encryption:** AES-256 or AES-128 (below).
- **Six languages.** English, 中文, Français, Русский, Español and العربية, the UN's official languages. *Auto* follows the browser's language. Arabic gets a fully mirrored right-to-left layout. Dates and times follow the language, and the server's error messages are translated too. The translations are built into `index.html`, so there is no extra file to deploy.
- **Choice of encryption method.** AES-256-GCM stays the default and the recommendation; AES-128-GCM is optional. It applies to the saved message history and to the files you send. Each message and file carries its own method, so the other person always reads it correctly, whatever their own setting is.
- **Voice messages.** A microphone button next to Send turns the typing bar into a recorder: ✕ on the left, live level dashes in the middle that jump as you speak, a timer and a stop square on the right. After stopping, the bar shows your recording (▶ to preview, ✕ to discard) and the stop square becomes a ✓; tapping ✓ sends it. Recordings are limited to **1 minute**. They follow the encryption method chosen in Settings, are accepted automatically by the receiver, and play in the chat with a waveform player.
- **Text size** now scales text across the whole app, not just messages.

### Improved

- **Sidebar focus bar.** The marker next to the open chat now accelerates, cruises and settles, instead of jumping most of the way at once and then crawling. Its stretch effect is subtler.
- **Settings animation.** Every row of an options pane fades in one after another, top to bottom.
- **Faster sending.** A voice message now streams right behind its offer instead of waiting for the receiver's accept, which saves a full network round trip. The encryption key is prepared while you are still recording, "sent" and "received" no longer wait for the local database write (it happens in the background), chunk pacing no longer relies on timers that browsers throttle in background tabs, and recordings are mono at 24 kbps (about a quarter smaller). On a simulated link a voice message became playable about **45–50% sooner**. Regular files still wait for the receiver to accept, and large files are limited by bandwidth.
- **Voice recorder layout.** The ✕ and the ■ / ✓ buttons are centred exactly on the attach and Send buttons, so the thumb never has to move, and the composer keeps its height. After stopping, the recording is shown as a rounded player (play button, smooth waveform drawn from the actual recording, duration) in the same style as the voice message in the chat.
- **Conversation list.** The preview and time now update when a file or voice message arrives or is sent (they used to wait for the next text message).
- **Accessibility.** The settings sections are a proper tab list (arrow keys, Home / End), Esc closes the dialog and returns focus, and the page sets `lang` and `dir` for screen readers. Message text picks its own direction, so mixed-language chats read correctly.

### Fixed

- **Clearing a chat now also clears its Shared files.** Before, the files stayed listed after *Clear conversation*. Now the list follows the chat and only shows files that are still part of it. It works per account, like messages: the other person keeps theirs until they clear too, and once both have, the file records are deleted. Files still being transferred stay listed, and files shared after a clear show up normally.

- **Voice recording starts when the bar says it does.** The recording bar now appears only once the recorder has really started and produced audio; until then the microphone button pulses. The clock and the 1-minute limit start at that moment. The microphone, the level meter and the encryption key are opened in parallel inside the click, and the browser's echo-cancellation and noise-suppression (whose warm-up could swallow the first words) are off, so recordings are raw.

### Under the hood

- **API:** `POST friends/history` accepts an optional `alg` (`A256GCM` or `A128GCM`); omitted means AES-256-GCM, anything else returns `400 invalid_alg`. `GET friends/history-get` returns each message's `alg`.
- **Data:** history records gain an `a` field naming their method; records without it are AES-256-GCM. The AES-128 key is derived from the existing pair key with HKDF-SHA-256, so no new key is stored. File offers and every `file-chunk` frame carry `alg`.
- **Files list:** `GET files/meta-list` leaves out files the caller's account cleared, and `friends/clear` destroys a file's metadata once both accounts cleared it. The cleared-ids ledger accepts `file-<fileId>` or the bare `fileId`.
- **Voice messages** reuse the file pipeline: a file offer with an extra `voice: { dur, peaks }` field, sent over the same encrypted `file-chunk` frames (so `alg` applies). The sender does not wait for an accept: the chunks follow the offer on the same ordered channel. The receiver auto-accepts an offer only if it is `audio/*`, at most 2 MB and at most 61 s (its `file-accept` carries `auto: true`, which the sender treats as an echo); anything else gets the normal *Accept / Decline* card, and a later non-automatic accept makes the sender send the data once more. No server change: the metadata record is the same as for any file.
- **Browser storage:** new `wh-settings` key (all personal settings except theme). `chat-theme` is unchanged.
- **Nothing new to configure:** no new files to deploy, bindings or environment variables. Files changed: `index.html`, `functions/_lib/friends.js`, `functions/api/friends/history.js`, this README, and the version number in `package.json`.

### Upgrading from v1.0.0

1. **Deploy the whole project**, not just `index.html`. The browser and the functions work together for the encryption choice and the shared-files clearing.
2. **No migration.** Accounts, friendships and history are untouched; existing messages are read as AES-256-GCM.
3. **Hard refresh** (Ctrl/⌘ + Shift + R) so browsers don't keep the old page.
4. **Mixed versions:** an old server ignores `alg`, so messages stay AES-256 until the functions are updated. A person still on a v1.0.0 page receives a voice message as an ordinary file (with an *Accept* card) rather than a player. A browser still showing v1.0.0 can't decrypt AES-128 file chunks, so keep **AES-256** for file transfers until everyone has refreshed. Saved messages are decrypted by the server and are readable by any version.

### v1.0.0

The first release: accounts with 8-digit IDs, friend requests, live WebRTC chat with an encrypted KV archive (AES-256-GCM), peer-to-peer file transfer, delivered and read ticks, 10-minute recall, per-account clear conversation, notifications with per-chat mute, and a light/dark toggle.

---

## Contents

1. [What's new in v1.0.1](#whats-new-in-v101)
2. [How it works](#how-it-works)
3. [Project layout](#project-layout)
4. [Deploy](#deploy)
5. [Using the app](#using-the-app)
6. [Settings](#settings)
7. [Languages](#languages)
8. [Encryption and privacy](#encryption-and-privacy)
9. [Data model (KV)](#data-model-kv)
10. [API](#api)
11. [Browser storage](#browser-storage)
12. [Security notes](#security-notes)
13. [Limits](#limits)
14. [Troubleshooting](#troubleshooting)

---

## How it works

```
                     ┌──────────────────────── Cloudflare ────────────────────────┐
  Browser A ─ HTTPS ─┤  Pages (index.html)   Pages Functions (/api/*)  ─►  KV      │
  Browser B ─ HTTPS ─┤                       accounts · friends · history · files   │
                     └─────────────────────────────────────────────────────────────┘
       │                                                                  ▲
       └──────── WebRTC data channel (live messages, file chunks) ────────┘
                 found via public Nostr relays (signalling only)
```

- **Two delivery paths.** The live path is a direct WebRTC channel between the two browsers. The archive path is KV: every message is written there (encrypted) and every client polls it, once a second while the direct channel to a friend isn't open and about every 4 seconds while it is (that is how read and delivered ticks catch up). A message always arrives, even if the other person opens the page later or the channel never comes up.
- **No server-side session memory.** A session is a random token in an `HttpOnly` cookie; KV only stores its SHA-256.
- **Presence.** Each open tab sends a heartbeat; a person counts as online while their heartbeat key (15-second TTL) exists in KV, or while the direct channel to them is up.
- **Files never touch KV.** The bytes travel over the data channel; KV only holds a small metadata record so a file reappears in the *Shared files* list on a new device.

---

## Project layout

```
index.html                     the whole front end: HTML + CSS + JS + UI translations, one file
_headers                       security headers and Content-Security-Policy
package.json                   wrangler scripts (dev / deploy)
wrangler.example.toml          optional: KV binding as code
functions/
  _lib/auth.js                 sessions, password hashing, rate limiting, request guards
  _lib/friends.js              pairing, encrypted history, receipts, cleared ledger, file metadata
  api/auth/                    register · login · logout · me
  api/account/                 username · password · profile
  api/friends/                 request · respond · list · history · history-get · ack · recall · clear
  api/files/                   meta · meta-list
  api/presence/                beat · who
```

There is nothing to compile. `index.html` is served as-is, and every file under `functions/` becomes a route (`functions/api/auth/login.js` → `POST /api/auth/login`).

---

## Deploy

**Requirements:** a Cloudflare account (the free plan works) and, for the command-line route, Node.js.

### From the dashboard

1. **Create a KV namespace:** Storage & Databases → KV → *Create*.
2. **Create a Pages project** from this repository: framework preset *None*, build command *empty*, output directory `/`.
3. **Bind the namespace:** the project's Settings → Bindings → *KV namespace* → variable name **`WORM_HOLE`**. Do this for **both** Production and Preview.
4. Deploy. Nothing else is required.

### From the command line

```bash
npm install
npm run deploy        # wrangler pages deploy .
```

The first deploy creates the Pages project; add the `WORM_HOLE` KV binding in the dashboard as in step 3 above and deploy again.

### Local development

```bash
npm install
npm run dev           # wrangler pages dev . --kv WORM_HOLE   (local KV, no cloud account needed)
```

### Optional configuration

| Setting | Where | Default | Meaning |
|---|---|---|---|
| `PBKDF2_ITERATIONS` | environment variable | `100000` | Password-hash cost, clamped to 10 000 – 100 000 (the Workers maximum). Each user record stores the count it was hashed with, so changing it never locks anyone out. |
| Bindings as code | rename `wrangler.example.toml` to `wrangler.toml` | – | Fill in the namespace ids. Once this file exists the dashboard's Bindings page becomes read-only. |
| Signalling relays | `RELAY_URLS` in `index.html` | 4 public Nostr relays | Swap in your own to avoid third parties. |

> **Updating an existing deployment:** deploy the whole project again, not just `index.html`. The browser and the functions evolve together (for example the encryption method and the shared-files clearing need both sides).

---

## Using the app

**Sign up / sign in.** Create an account with a username (3–20 letters, digits or `_`, starting with a letter) and a password (8–128 characters). You can sign in with the username or the 8-digit ID. The ID is shown after registration and in the sidebar footer; it can't be changed.

**Add a friend.** The **+** button in the sidebar takes their 8-digit ID and sends a request. Incoming requests appear above the conversation list with *Accept* / *Decline*.

**Chat.**
- **Enter** sends and **Shift+Enter** adds a line (or the reverse, see [Messages settings](#messages-settings)).
- Hover (or tap) a message of yours for **Copy** and **Recall**. Recall works for 10 minutes; the text is removed from KV and the other side shows "Message recalled".
- Ticks show the state of your messages: sent, delivered, read.
- **Ctrl/⌘ + K** focuses conversation search; the search icon in the chat header searches inside the open chat.

**Send files.** Use the paperclip, drag a file onto the chat, or paste from the clipboard. The other person gets an *Accept / Decline* card; nothing is transferred until they accept. Images open in a viewer with zoom and arrow-key navigation; videos and audio play inline.

**Send a voice message.** Tap the microphone button (browsers ask for microphone permission the first time, and need https or localhost). The button pulses while the microphone opens, then the typing bar becomes a recorder: **✕** cancels, the dashes in the middle jump with your voice, the timer counts toward the **1:00** limit (it stops by itself there), and the **■** stops. Then you can press **▶** to listen, **✕** to throw it away, or **✓** to send. Voice messages travel peer to peer like files, so the other person has to be online and connected; otherwise you get a notice and your recording is kept. The receiver accepts them automatically, and they play in the chat with a waveform player. Leaving the chat while recording discards the recording.

**Contact panel.** Mute notifications, search the chat, see the ID and local time of the other person, and browse *Shared files*.

**Clear conversation** (chat menu). Hides the messages **and the shared files** of that chat for your account on every device. The other person keeps their copy until they clear it too; when both have, the records are deleted from KV. New messages and files after a clear appear normally. See [Clearing a conversation](#clearing-a-conversation).

**Notifications and mute.**
- On first sign-in a small card asks to turn notifications on (browsers need a click). *Not now* asks again after 7 days.
- A new message or file request shows a system notification with the sender's name and a short preview. There is one notification per chat, updated in place; clicking it opens the chat.
- Nothing pops up for the chat you are looking at while the window is visible and focused.
- The tab title shows the unread count, for example `(3) Messages`.
- **Mute** (contact panel or chat menu) is per account and stored in the browser. A muted chat gets no notification and is left out of the tab-title count; its unread badge still counts.
- Notifications work while the page is open, including as a background tab. There is no push server, so nothing arrives after the app is fully closed. Some mobile browsers only allow notifications through a service worker, which this project does not include.

---

## Settings

The **gear** button in the sidebar footer opens a dialog over a blurred app: sections on the left, options on the right. Everything here is personal to the browser (see [Browser storage](#browser-storage)) except **Account** (stored on your account, so it follows you to every device) and the encryption method of the messages you send.

### Appearance

| Option | Values | Notes |
|---|---|---|
| Theme | Light · Dark · System | *System* follows the OS and reacts when it changes. The sign-in screen has its own small theme toggle. |
| Language | Auto · English · 中文 · Français · Русский · Español · العربية | See [Languages](#languages). |
| Text size | Small · Default · Large | Scales text across the whole app. |
| Compact messages | on / off | Tighter spacing between messages. |
| Reduce motion | on / off | Fewer sliding and fading effects. The OS "reduce motion" setting is honoured as well. |

### Notifications

| Option | Notes |
|---|---|
| Desktop notifications | The master switch. It asks the browser for permission when needed, and explains when notifications are blocked or unsupported. Turning it off pauses alerts without touching browser settings. |
| Show message preview | Off: alerts only say "New message". |
| Send a test alert | Shows how a notification looks. |
| Unread count in tab title | Toggles the `(3) Messages` prefix. |
| Muted chats | Lists muted chats with an *Unmute* button each. |

### Messages settings

| Option | Notes |
|---|---|
| Enter sends message | On: Enter sends. Off: Ctrl/⌘ + Enter sends and Enter adds a new line. |
| Time format | Auto · 12-hour · 24-hour. Applies to chats and the conversation list immediately. |
| Read receipts | Off: people see your replies as delivered but never as read. |
| Typing indicator | Off: people don't see when you're typing. |

### Encryption

Choose the method used for what you send: **AES-256** (default, recommended) or **AES-128**. Details in [Encryption and privacy](#encryption-and-privacy).

**Reset to defaults** (bottom of the section list) restores every option, including theme and language.

---


### Account

Sits second to last, just above About. It lets you change your username and password and set a small profile. **Your 8-digit ID never changes**, and friendships, history and files all refer to people by ID, so nothing breaks when you rename.

The page is a short list of rows. **No input bars are shown until you press a row's button** (*Change*, *Edit*, *Change password*); the form opens under that row and closes again after saving, on **Cancel**, or on **Esc** (which closes only the form; a second Esc closes Settings).

- **Username** (first row of *Profile*): press *Change*, type the new name and confirm with your **current password**. The old name is released straight away and can be taken by someone else. You can sign in with the new username or with your ID. A username can be changed **once every 24 hours** (`USERNAME_COOLDOWN_MS` in `functions/_lib/auth.js`); only changing the capitals (`alice` → `Alice`) is free. Five wrong passwords lock the form for 15 minutes.
- **About me** (up to 120 characters): a one-line status shown in your contact info, to accepted friends only.
- **Avatar color:** twelve colors or *Default* (derived from your ID). Applied immediately.
- **Password** (under *Sign-in*): enter the current password and the new one twice (8–128 characters, different from the current). **Every other device is signed out** and returns to the sign-in screen within about a minute; this device stays signed in. Five wrong "current password" attempts lock the form for 15 minutes.
- **Your ID** with a Copy button, and **Sign out**.

Friends see a new username, about-me line or color the next time their app refreshes the friends list: every minute, and whenever the tab becomes visible again (longer if KV is slow to propagate). The same refresh updates *your* other devices.

The about-me line is plain text: control characters and invisible direction overrides are rejected, and the page escapes it wherever it is shown.

### About

Shows the app's name and **version** (`APP_VERSION` in `index.html`; keep it in step with `package.json` and this README), links to the **GitHub repository** and its **issues** page, a one-line summary of what Wormhole is built with, and the browser and system you are using. **Copy details** puts a short summary on the clipboard (version, browser, language, window size, secure-connection and online status, encryption method, time) to paste into a bug report. It contains no account name, ID or messages.

## Languages

The interface ships in the six official UN languages: **English, 中文 (简体), Français, Русский, Español, العربية**. Pick one in *Settings → Appearance → Language*, or leave it on **Auto**, which follows the browser's language and falls back to English. The choice is saved in the browser and applied to `<html lang dir>` before the first paint.

- **Everything is translated:** the interface, toasts, notifications, sign-in screens, date labels, and the server's error messages (translated in the browser).
- **Arabic is right-to-left.** The layout mirrors: the sidebar sits on the right, your own messages on the left, and panels and menus slide in from the mirrored side. Message text uses `dir="auto"`, so mixed Arabic / English chats read correctly.
- **Dates and times** use the language's locale (Arabic uses Latin digits, like the 8-digit IDs).

**How it works.** English text is the key. The code calls `tr('Some text', { vars })`, which looks the text up in `window.WH_I18N[lang]` and falls back to the English itself, so a missing translation never breaks the UI. The dictionary is the `/*i18n:start*/ … /*i18n:end*/` block in the `<head>` of `index.html`, so the app has no separate translation file to deploy. Static markup keeps its English text; at start-up every known text node and `placeholder` / `aria-label` / `title` is registered once and re-written on each language change.

**Adding a language:**
1. Add an entry to `LANGS` in the main script (`code`, native `name`, `html` language tag, `locale`, `dir`).
2. Add the code to the allowed list in the small `<head>` script that sets `lang` / `dir` before first paint.
3. Add a block for it to `WH_I18N` with the same keys as the others (copy a block and translate the values; keep `{placeholders}` intact).
4. For a right-to-left language, the `:root[dir="rtl"]` rules at the end of the stylesheet already apply.

---

## Encryption and privacy

| Data | Protection |
|---|---|
| Live messages | Sent over a WebRTC data channel, which the browser encrypts (DTLS). |
| Message archive in KV | AES-GCM with a per-pair key, encrypted by the server. |
| File bytes and voice messages | Never stored. Sent over the data channel in 128 KB chunks, each chunk encrypted with AES-GCM in the browser on top of DTLS. A voice message is a small audio file, so it uses the same method you chose in Settings. |
| Passwords | Salted PBKDF2-SHA256 hash (default 100 000 iterations); the password itself is never stored. |
| Sessions | Random token in an `HttpOnly; SameSite=Lax` cookie (`Secure` on https); KV holds only its SHA-256, so a KV read can't be replayed as a login. |

### Choosing AES-256 or AES-128

The **sender** picks the method and every encrypted item carries it, so the reader never needs to know the sender's setting:

- **Message archive:** the browser sends `alg` with `POST /api/friends/history`; the server encrypts with it and stores it on the record as `a`. A missing `a` (records from before this option existed) means AES-256-GCM. An unknown `alg` is rejected with `400 invalid_alg`. `history-get` returns each message's `alg`.
- **Files and voice messages:** the offer and every `file-chunk` frame carry `alg`; the receiver decrypts each chunk with the method named in that chunk (missing or unknown = AES-256-GCM).
- **Keys:** AES-256-GCM uses the pair key directly. AES-128-GCM uses a 128-bit key derived from the same pair key with HKDF-SHA-256 (zero salt, info `wh-aes-128-gcm`), computed identically on the server and in the browser, so no extra key is stored.
- **Not affected:** live P2P messages (WebRTC's own encryption) and messages already sent. Each keeps the method it was sent with, so changing the setting never makes old history unreadable, and people can always read what you send.

AES-128 is still considered secure; AES-256 has the larger safety margin and is the default.

> **Read this before trusting it.** The archive is encrypted at rest but **not zero-knowledge**: each chat's key sits in the same KV namespace (`pairkey:`) so that new devices can recover history. That protects against a casual look at one `hist:` value; it does **not** protect against someone with full read access to the namespace, which includes you as the owner and anyone with a Cloudflare API token for it. Treat the namespace like a database of plaintext.

---

## Data model (KV)

Everything lives in **one** KV namespace (binding `WORM_HOLE`). KV is a flat key → string store, so the "tables" below are key prefixes and structured values are JSON strings. User ids in pair keys are always written in **canonical order** (the lexically smaller first), so A→B and B→A resolve to the same key. `<A>:<B>` below means that sorted pair; `<U>` / `<P>` means owner / peer (directional).

| Key | Value | Written by | Lifetime |
|---|---|---|---|
| `user:id:<id>` | JSON user record | register / rename / profile | permanent |
| `user:name:<lowercase-name>` | the user's `<id>` | register / rename | permanent (released on rename) |
| `session:<sha256(token)>` | JSON `{ uid, exp }` | login / register | 7 days |
| `idx:<id>` | JSON array of peer ids | friend request / accept | permanent |
| `friend:<A>:<B>` | JSON `{ status, by, at }` | request / respond | permanent (deleted on decline) |
| `pairkey:<A>:<B>` | base64url 32-byte AES key | first request / first history write | permanent |
| `hist:<A>:<B>` | JSON array of message records | send / ack / recall / clear | refreshed to 10 years on every write |
| `clr:<U>:<P>` | JSON `{ ids: [...] }` | **U's** clear | refreshed to 10 years |
| `files:<A>:<B>` | JSON array of file metadata | send / receive / clear | refreshed to 10 years |
| `present:<id>` | JSON `{ at }` | heartbeat | 15 seconds |
| `rl:<bucket>` | JSON `{ n }` | rate limiter | 60 s – 1 h |

### Record shapes

**`user:id:<id>`**

```json
{
  "id": "48213907",
  "username": "Alice",
  "usernameLower": "alice",
  "pw": { "algo": "PBKDF2-SHA256", "hash": "…", "salt": "…", "iterations": 100000 },
  "createdAt": "2026-10-30T12:00:00.000Z",
  "usernameChangedAt": 1796000000000,
  "pwChangedAt": 1796000000000,
  "profile": { "bio": "Hello there", "hue": 210 }
}
```

`usernameChangedAt` (rename cooldown), `pwChangedAt` (sessions created before it are rejected) and `profile` are optional; they appear once the user has used the Account settings. The server never sends the whole record to a browser: `publicUser` (id, username, hue) goes to anyone who knows the ID, `friendUser` adds `bio` for accepted friends, and `selfUser` adds the cooldown for the owner.

Usernames start with a letter (3–20 characters of `A-Za-z0-9_`), so a username can never be confused with an 8-digit ID at sign-in. IDs are uniformly random in `10000000–99999999`.

**`friend:<A>:<B>`**: `status` is `"pending"` or `"friend"`, `by` is who sent the request, `at` is a millisecond timestamp. **`idx:<id>`** is a per-user list of every peer with a pending or accepted relation, so listing friends never needs a KV scan.

**`hist:<A>:<B>`** is an array, oldest first, capped at the newest **200** records:

```jsonc
[{
  "id": "k3j9x0…",              // message id (also the P2P id)
  "from": "48213907",           // sender
  "c": "…base64url…",           // ciphertext, see below
  "a": "A256GCM",               // method used for `c`: A256GCM | A128GCM (absent = A256GCM)
  "at": 1761825600000,          // SERVER time when it was archived
  "seenBy": ["20481733"],       // delivered receipts, written only by the receiver
  "readBy": ["20481733"],       // read receipts (a superset of seenBy)
  "recalled": true,             // tombstone: `c` removed, id/from/at kept
  "recalledAt": 1761825650000,
  "hiddenBy": ["…"]             // legacy field from older versions; still honoured, no longer written
}]
```

`c` is one base64url string: `[ 12-byte random IV ][ ciphertext + 16-byte GCM tag ]`, AES-GCM with the constant additional-data string `wh-msg`, keyed by the pair's `pairkey` (or the HKDF-derived key for AES-128). A recalled message becomes a **tombstone** with no `c`: the ciphertext is really gone from KV, but the other person's devices learn it was recalled.

**`clr:<U>:<P>`** is the account-level *cleared ledger* (below), capped at the newest 600 ids.

**`files:<A>:<B>`** is capped at 100 records:

```json
[{ "fileId": "…", "name": "report.pdf", "type": "application/pdf", "size": 482113, "at": 1761825600000, "status": "sent" }]
```

`status` is `sending`, `sent` or `received`. File **content is never stored**.

**`rl:<bucket>`** are best-effort throttling counters: `login:<ip>:<sha256(identifier)>` (5 failures per 15 minutes), `reg:<ip>` (10 accounts per hour), `frr:<ip>` (20 friend requests per hour), `uname:<id>` (5 wrong passwords per 15 minutes on the username form), `pw:<id>` (5 wrong current passwords per 15 minutes on the password form), `prof:<id>` (60 profile saves per hour). KV is eventually consistent, so add a Cloudflare WAF rate-limit rule on `/api/auth/*` if you need a hard cap.

### Clearing a conversation

Clearing belongs to the **account**, not the device:

1. Account A clears (on any device). The ids that device was showing, plus the ids of the files in the *Shared files* list, are added to A's ledger `clr:A:B`. A's other devices read that ledger on their next history poll and drop the same messages, local caches and stored file content. B is untouched and still sees everything.
2. When B clears the same messages, their ids are in **both** ledgers and the server **deletes those records from `hist`**. Whichever account clears second triggers the delete.
3. Ledgers keep the ids after the records are gone, so a stale device can learn a message is gone and a late duplicate can't bring it back.

**Shared files follow the chat.** A file's chat bubble has the message id `file-<fileId>`. The *Shared files* list shows only files that are still part of the conversation:
- `GET /api/files/meta-list` leaves out files the caller's account cleared (it accepts either `file-<fileId>` or the bare `fileId` in the ledger);
- the browser filters the list with its own copy of the ledger as well;
- a file's metadata record is destroyed once **both** accounts have cleared it;
- files still being transferred keep their bubble and stay listed.

### Consistency

KV is **eventually consistent** (changes can take up to about a minute to be visible everywhere) and has no transactions. Writers are therefore additive: receipt flags are owned by the receiver and only ever added, ledgers have one writer each, and every `hist` write re-reads before it writes. Two writes to the *same* `hist` key in the same instant can still lose one of them; that is a KV limitation.

---

## API

All endpoints take and return JSON, answer with `{ ok: true, … }` or `{ ok: false, error: { code, message } }`, and require the session cookie except `register` and `login`. Methods are `POST` unless marked `GET`. Every state-changing request also has its `Origin` checked against the site, on top of `SameSite=Lax`.

| Endpoint | Purpose |
|---|---|
| `auth/register`, `auth/login`, `auth/logout`, `GET auth/me` | accounts and sessions |
| `account/username` | change my username `{ username, password }`; needs the current password, 24-hour cooldown (`429 cooldown` with `retryAt`), `409 username_taken` |
| `account/password` | change my password `{ current, password, confirm }`; signs out every other device and returns a fresh session cookie for this one |
| `account/profile` | any of `{ bio, hue }`; `''` or `null` clears the about-me line, `hue: null` restores the default color |
| `friends/request`, `friends/respond`, `GET friends/list` | friend graph (`list` includes each friend's `hue` and `bio`) |
| `friends/history` | archive one message `{ uuid, text, id?, alg? }`; the server encrypts it |
| `GET friends/history-get?uuid=` | my visible history `{ key, cleared: [id], msgs: [...] }`; each message includes `alg` |
| `friends/ack` | delivered / read receipts |
| `friends/recall` | recall a message (10-minute window plus a 15-second grace) |
| `friends/clear` | clear for **my account** `{ uuid, ids? }` |
| `files/meta`, `GET files/meta-list?uuid=` | file metadata (the list excludes files my account cleared) |
| `presence/beat`, `GET presence/who?uuid=` | online status |

Error messages are English; the browser translates the known ones.

### Live (peer-to-peer) messages

Sent over the WebRTC data channel as small objects with a `kind`: `msg`, `read`, `seen`, `typing`, `recall`, and for files and voice messages `file-offer`, `file-accept`, `file-reject`, `file-chunk` and `file-done` (a voice message is a `file-offer` with a `voice` field). The room name is derived from the sorted pair of ids, so both sides join the same room without any extra round trip.

---

## Browser storage

| Where | Key | Holds |
|---|---|---|
| `localStorage` | `wh-settings` | JSON of all personal settings except theme: `textSize`, `compact`, `reduceMotion`, `notify`, `preview`, `titleCount`, `enterSend`, `timeFmt`, `readReceipts`, `typing`, `lang` (`auto` or a language code), `encryption` (`A256GCM` or `A128GCM`) |
| `localStorage` | `chat-theme` | `light` or `dark`; absent means follow the system (read before first paint) |
| `localStorage` | `wh-muted:<id>` | muted chats of the signed-in account |
| `localStorage` | `wh-cache:<id>` | local copy of recent messages |
| `localStorage` | `wh-cleared:<id>` | this device's copy of the account's cleared-ids ledger |
| `localStorage` | `wh-notif-ask` | when "Not now" was chosen on the notification card |
| IndexedDB | `wormhole-files` | the content of files sent or received on this device |

Deleting browser data removes settings and local file content, never the account or the KV archive.

---

## Security notes

- The archive is encrypted at rest but not zero-knowledge; see the warning under [Encryption and privacy](#encryption-and-privacy).
- Live traffic is encrypted by WebRTC; file chunks add a per-chunk AES-GCM layer.
- Public Nostr relays are used **only** for WebRTC signalling; message content never goes through them. The relay list is pinned in `index.html` (`RELAY_URLS`).
- The Trystero library is loaded from jsDelivr (version pinned to `0.26.0`). The Content-Security-Policy in `_headers` allows that origin, WebSocket connections for the relays, `blob:` for received images and media, and nothing else third-party.
- Changing a username requires the current password and is throttled; it claims the new name, writes the record, then releases the old name, so a failure in the middle never leaves the account without a working login name. KV has no atomic compare-and-set, so two people claiming the same free name in the same instant is best-effort (the loser is told it is taken), as for registration.
- Changing the password stamps the account with `pwChangedAt`; `getSessionRecord` rejects any session older than that stamp, so every other device is signed out (KV is eventually consistent, so allow up to a minute), and the response carries a new session for the device that changed it.
- Sessions last 7 days. Passwords are 8–128 characters. Login attempts are throttled per IP and identifier.
- `_headers` also sets `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin` and a restrictive `Permissions-Policy`.
- If you run this for other people, guard the KV namespace and your Cloudflare API tokens accordingly: they can read everything, including pair keys.

---

## Limits

- History is capped at the newest **200** messages per chat; file metadata at **100** per chat; messages at **2000** characters; voice messages at **1 minute** (and 2 MB on the receiving side; they are recorded as 16 kHz mono WAV, about 32 KB per second, which is why a full minute is just under that limit).
- A message cleared by one account stays visible to the other account until *they* clear it too (by design).
- Live delivery needs both devices online and able to reach a relay and each other (WebRTC, with no TURN server configured). When the direct channel can't be opened, messages still arrive through the KV archive on the next poll, but typing indicators, file transfers and voice messages need the direct channel.
- A username can be changed once every 24 hours.
- KV's eventual consistency means other devices may take up to about a minute to reflect a change made from a different region.
- Notifications need the page to be open (a background tab is fine) and a secure (https) origin.

---

## Troubleshooting

| Symptom | What to check |
|---|---|
| Every API call fails with *Server is missing the WORM_HOLE KV binding* | The KV namespace isn't bound. Add the binding named exactly `WORM_HOLE` for Production **and** Preview, then redeploy. |
| The language (or another new feature) doesn't change after an update | The browser is serving the old page. Hard refresh (Ctrl/⌘ + Shift + R) and make sure the new `index.html` is what's deployed. |
| Messages arrive but files or "typing…" don't | The direct WebRTC channel isn't up (restrictive network, blocked relays). Try another network, or set your own relays in `RELAY_URLS`. |
| Notifications never appear | The site must be on https and the permission must be *Allow* in the browser's site settings; also check *Settings → Notifications* isn't paused and the chat isn't muted. |
| The microphone button does nothing, or says access was denied | The page must be on https (or localhost) and the browser's site permission for the microphone must be *Allow*. Without Web Audio support the button is hidden. |
| Voice message is very quiet, or the first words are missing | The recorder captures the raw microphone and evens out the loudness after you press stop, but it cannot recover what the microphone never delivered. On a Mac, raise **System Settings → Sound → Input volume**. **Safari** can deliver silence for about 3 seconds after the microphone opens; the button pulses (*Getting the microphone ready…*) and the bar appears when sound actually starts, so wait for the bar before speaking. Open the page with `?voicedebug` at the end of the address to see the measured noise, voice and gain after each recording. |
| "They need to be online to receive a voice message" | Voice messages go over the direct connection like files; wait until the other person is online (their chat header shows *Online*) and try again. Your recording is kept meanwhile. |
| "Too many attempts" at sign-in | The login throttle (5 failures per 15 minutes per IP and account) kicked in; wait and retry. |
