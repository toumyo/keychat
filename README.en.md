# KeyChat v2.3

## v2.3.9 · 2026-12-04

CI pins Ubuntu 24.04 and bounds browser dependency installation retries. Production smoke tolerates bounded release propagation while invalid configuration or a persistent mismatch still fails. See [CI reliability](docs/CI-RELIABILITY.md).


## v2.3.8 · 2026-12-04

MP4/WebM attachments can now be decrypted locally for manual video preview. Closing or locking clears playback resources. The 10 MiB limit remains; codec support depends on the browser. See [video preview guide](docs/VIDEO-PREVIEW.md).


## v2.3.7 · 2026-12-04

Lossless address interning expands admission history from 32 to 128 operations while preserving every signature and rollback check. Existing history converts on its next mutation. Refresh all clients; older versions cannot read the compact encoding. See [admission guide](docs/GROUP-ADMISSION.md).


## v2.3.6 · 2026-12-03

Owners can select invite-only admission under Members. Managers preapprove chat identities; unapproved identities cannot submit requests. Existing members retain access. Refresh all clients. See [admission guide](docs/GROUP-ADMISSION.md).


## v2.3.5

Managers can revoke approval for identities outside an approval group. Active and retained offline members are protected; revoked identities must apply again. Refresh all clients before use. See [admission guide](docs/GROUP-ADMISSION.md).


## v2.3.4

Group managers can preapprove a specific chat identity before its first join. Refresh all clients before using invitations. Invitations count toward the existing policy budget and do not send notifications or share room credentials. See [admission guide](docs/GROUP-ADMISSION.md).


[中文](README.md) · [Deployment](docs/DEPLOYMENT.md) · [Protocol](docs/PROTOCOL.md) · [Security](SECURITY.md)

End-to-end encrypted chat on Cloudflare Workers and Durable Objects. Live relay is the default; conversations can opt into encrypted offline delivery for up to 24 hours. The server never receives message decryption keys.

![KeyChat](docs/screenshots/wechat.png)

## v2.3.3

AI local search now supports older-page cursors, sender/type/time filters and retraction-aware views. Refresh the web client and restart Bridge/MCP; see [AI documentation](docs/AI.md).

## v2.3.2

Optional group admission approval, signed manager decisions and client-side authorization checks before key distribution. Pending applicants receive no membership or history. Refresh all clients; see [admission limits and behavior](docs/GROUP-ADMISSION.md).

## v2.3.1

Restores the stylesheet overwritten by HTML, refines desktop/mobile login, and adds signed group administrator changes and ownership transfer. Refresh all clients before using group roles. See [group role details](docs/GROUP-ROLES.md).

## v2.3.0

Adds screen sharing, device selection, voice messages, optional image metadata cleanup, encrypted read-only history archives, a local address book and invitation QR, history pagination, authenticated edits/retractions, and resumable authenticated file parts. Both peers must refresh for multipart attachments and message changes. See [release notes](CHANGELOG.md) and [usage details](docs/V2.3.md).

## Features

- WeChat, QQ and iMessage inspired themes; responsive desktop/mobile layouts; Chinese, Japanese and English.
- Password rooms: PBKDF2-SHA256 (600,000 rounds), then domain-separated HKDF room IDs and authentication keys. Nonempty passwords require 12 characters.
- Private chats: identity-signed ephemeral ECDH, classical Double Ratchet and six-group safety codes.
- Groups: independent Sender Keys, rotation on membership changes, owner removal and member limits.
- Local identity vault: password-encrypted AES-GCM or WebAuthn PRF where supported; memory-only remains available. No plaintext private-key persistence.
- Persistent replay checks, ±2-minute live timestamp window and 256-byte message padding.
- Optional 24-hour offline ciphertext, encrypted local session recovery, recipient acknowledgements and automatic expiry.
- Browser-encrypted R2 attachments, maximum 10 MiB, expiring after 24 hours.
- WebRTC voice/video in private chats with encrypted signaling and optional Cloudflare TURN.
- Installable PWA and opt-in generic push notifications for private invitations.
- Encrypted local aliases, ENS lookup, sanitized Markdown, typing, reactions and address mentions.
- MetaMask login derives a separate chat identity from a purpose- and origin-bound signature.

## Development

Node.js 24+:

```sh
npm ci
npm run build
npm run dev
```

Use the localhost URL printed by Wrangler. Only local development bypasses Turnstile. R2, Web Push and TURN require configuration; see [deployment](docs/DEPLOYMENT.md).

For a completely local demonstration including emulated R2, run `npm run build` then `node test/server.mjs` and visit `http://127.0.0.1:8791`. Use separate browser profiles for different identities. Never publish the local test server.

## Use

Create/import a key and back it up. Select memory-only, a password vault or a supported PRF Passkey. Join the same room name/password or invite another **chat address**. A wallet address is not the derived chat address; ENS resolution is optional and does not automatically discover someone's derived identity.

Both parties must be online for initial private-session establishment. Compare safety codes through a trusted channel. Offline delivery requires a saved encrypted vault and recovery of the original browser session. Already-read plaintext history stays in page memory only.

Passkey PRF support varies by browser and authenticator; unsupported devices can explicitly choose password storage. Wallet identity derivation depends on the wallet, signing result and origin. Keep a private-key backup and never disclose the derivation signature.

## Verification

```sh
npm run check
npx playwright install chromium
npm run test:browser
npm audit --audit-level=high
```

`PLAYWRIGHT_CHANNEL=chrome npm run test:browser` uses an installed Chrome. Media tests use synthetic camera/microphone streams. CI runs tests for pushes and pull requests and deploys main to `chat.toumyou.com` only after tests pass and production credentials are configured. Dependabot checks npm and Actions weekly.

| QQ | iMessage |
|---|---|
| ![QQ](docs/screenshots/qq.png) | ![iMessage](docs/screenshots/imessage.png) |

[Login](docs/screenshots/login.png) · [Mobile](docs/screenshots/mobile.png)

## Security scope

This is a custom implementation, not Signal wire compatibility or an independently audited cryptographic product. Forward secrecy does not protect a compromised active endpoint, unlocked vault, malicious extension or old vault backups. Traffic metadata and size buckets remain visible. Public rooms have no password secrecy; removing an identity cannot prevent a person from creating another one.

v2 intentionally breaks v1 room/session/ciphertext compatibility. Refresh all clients and establish new conversations. v1 API requests return 426. Read the [protocol and persistence inventory](docs/PROTOCOL.md) and [security policy](SECURITY.md).

License: see [LICENSE](LICENSE) (BSD-style terms; original attribution retained).

## v2.2 additions

Optional public usernames are off by default. Enable them in Settings → Public username. Exact searches can send invitations; the recipient must accept. Names use 3–32 ASCII letters/digits/underscores, start with a letter, and are case-insensitive. Listings expire in 90 days; saving renews them. Released names are held for 30 days, then may be reassigned. Verify long-term identity using the chat address and safety code.

Encrypted outboxes survive reload with a saved vault. Local message history is optional, encrypted in IndexedDB, and retained for 1/7/30 days (up to 2,000 messages; display/search show 100 matches). Delivery status means server acceptance or device receipt, never proof of reading. See [AI bridge / MCP setup](docs/AI.md) for explicitly scoped assistant access.

## v2.2.1 conversation preferences

Conversation settings now include pinning, message-alert muting, typing-status sharing and device receipts. Preferences are encrypted with the saved vault; without one they last only for the session. Muting hides badges, mentions and page-title alerts, while calls and invitation push remain unchanged. Disabling device receipts preserves server delivery acknowledgements. See [remaining work](docs/REMAINING.md).

## v2.2.2 people and invitations

Settings → People and invitations controls who may invite you (anyone, existing private conversations, nobody) and blocked chat addresses. Rules are stored as server-visible address metadata to filter offline invitations and push. Blocking suppresses new private content/calls and stops new sends, including AI sends; shared groups and existing history are unchanged. Unblocking resumes new messages without restoring suppressed content or automatically retrying pending sends. Messages already in transit cannot be recalled.

## v2.2.3 automatic locking

Settings offers opt-in auto-lock after 1/5/15/30 minutes without local interaction. A saved vault is required. Locking hides sensitive UI before storage completes, stops calls and revokes AI grants. Incoming messages and AI requests do not extend the timer. Browser suspension can delay execution; the deadline is checked again on visibility changes and before accepting further input. This is not an operating-system lock or a guarantee of JavaScript memory erasure.

## v2.2.4 conversation archive

Archive or restore a conversation in Conversation settings. Active and Archived views separate the lists; the archive entry shows the conversation count and non-muted unread messages. Archived conversations keep receiving messages and retain drafts, saved history, pending sends and privacy preferences. Archiving does not revoke AI grants or mute calls/notifications. A saved vault is required to retain the archive flag across sessions.

## v2.2.5 AI contract and delivery status

AI clients can query their own message delivery metadata with get_message_status under an existing send grant. Unknown status never implies failure; device receipt is not reading or receipt by every group member. The authenticated /v1/openapi.json endpoint and docs/openapi.json describe the HTTP contract; CI checks the generated document against runtime tool schemas. Restart local bridge/MCP processes when upgrading.

## v2.2.6 Attachment experience

Click to preview authenticated static PNG/JPEG images, limited to 4096 pixels per side. Transfers show progress and can be cancelled before the attachment enters the message outbox. Closing or locking releases the preview URL. HTML/SVG remain download-only. The 10 MiB / 24-hour limits remain; resumable uploads, voice messages and EXIF removal are not implemented. Cancelled uploads may leave ciphertext until TTL cleanup; expiry cannot erase downloaded copies.

See [CHANGELOG](CHANGELOG.md) and [GitHub Releases](https://github.com/toumyo/keychat/releases) for each version.
