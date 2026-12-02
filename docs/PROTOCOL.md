# KeyChat v2 protocol and storage

v2 uses a separate `/api/v2` namespace and `v2:` Durable Object names. v1 endpoints return 426. Existing v1 room IDs, ciphertext and sessions are intentionally incompatible.

## Identity and signing

Ethereum-style secp256k1 identities sign EIP-191 purpose-separated canonical messages. Login signs the server's one-use 32-byte nonce, host, channel and complete session hello. A separate signature authenticates the ephemeral ECDH public key, random session ID, room type, participants and offline policy to other clients. DM room IDs commit to exactly two sorted addresses; the server rejects any third identity.

Every packet signs its version, random ID, sender, intended recipient, session ID, timestamp, message kind, complete ratchet header, IV and ciphertext. The AES-GCM AAD binds the same routing context and ratchet header. Signatures must be low-S. Host/channel separation prevents cross-site or cross-room reuse.

Live packets are accepted only within ±120 seconds. Durable hashes and packet IDs prevent replay across hibernation/restarts; clients retain accepted IDs and reject repeated chain indices. Only explicitly enabled, authenticated history retrieval permits original signed timestamps up to 24 hours old. History never overwrites the signed timestamp with a fresh server timestamp.

## Password rooms

1. Normalize/trim the room name (NFC); leave password characters unchanged.
2. Derive a 32-byte master using PBKDF2-HMAC-SHA256, 600,000 rounds, with a versioned room-name salt.
3. HKDF-SHA256 with separate `room-id` and `room-auth` labels derives the room identifier and authentication secret.
4. Discard the master. The room ID is not enough to compute the authentication secret.

There is no fast password verifier. Nonempty passwords require at least 12 Unicode characters. Empty-password rooms are public. Iterations slow guessing; they do not give weak passwords high entropy.

## Private conversations

Each session uses identity-signed ephemeral secp256k1 ECDH, then a classical DH Double Ratchet with HKDF-SHA256 root steps, separate HMAC-SHA256 sending/receiving chains and AES-256-GCM per-message keys. The lexicographically lower address initiates. The responder ratchets on the first authenticated packet. The initial handshake private key is discarded after confirmation; retired DH secrets and consumed chain keys are no longer referenced by current state. Best-effort buffer overwriting is not a JavaScript memory-erasure guarantee.

The ratchet accepts up to 200 skipped message keys. Decryption takes place on a cloned state, committed only after successful authenticated decryption; forged packets cannot advance state. Private chat establishment requires both peers online. Reconnection to the same saved session resumes its ratchet. Changing a session establishes fresh keys.

Safety numbers are six five-digit groups derived from both sorted identity public keys. Compare them in person or through an independently trusted call. This is an application fingerprint format, not Signal's safety-number format.

## Group conversations

Every sender generates an independent random chain key and epoch. Keys are sent individually to authenticated members, encrypted with ephemeral pairwise ECDH plus the password-derived room authentication secret. The server never sees a plaintext sender key. Each sender advances a one-way HMAC chain per message. Key distributions carry increasing generation counters to prevent rollback.

Join, departure and removal rotate sender keys. The server assigns a membership revision; a group packet using a stale revision is rejected so it cannot be forwarded to a newly joined member before key distribution. The client retries with its new chain after membership synchronization. Group ciphertext AAD includes that revision. The room creator can remove identities; the relay persists the ban, clients exclude those identities from subsequent distributions, and sending chains rotate. Removal is not human identity verification: change the room password when excluding a person who can create another identity.

Saved offline members remain in the membership set for up to 24 hours; network disconnection is presence change, not deliberate departure. Explicit leave removes membership and rotates keys. Group ephemeral distribution keys remain for the session; endpoint/session compromise is outside the narrower guarantee against later compromise of the long-term identity key alone. This is not MLS post-compromise security.

## Padding and attachments

Text payloads are encoded as UTF-8, prefixed by a four-byte length and zero-padded to a multiple of 256 bytes before AES-GCM. Receivers validate length and padding. This reveals a size bucket, not exact length; traffic timing and large size classes remain visible.

Attachments use fresh random AES-256 keys and 96-bit IVs. Binary content is length-prefixed and padded to 4096-byte buckets before encryption. Only ciphertext goes to R2. A 256-bit random file ID is an unguessable download capability; name, MIME, exact original size, ID and decryption key are inside the encrypted chat message. Downloading a file ID without its key yields only ciphertext. HTML/SVG are downloaded as attachments, never executed inline. Limit: 10 MiB per original file. Upload requires an authenticated one-use permit. Per-identity durable quotas allow 20 file permits and 12 TURN credential requests per hour across rooms. Admission is capped at 30 attempts/minute per hashed IP; authenticated sockets use a 64-frame burst with 5/second refill. These limits reduce abuse; they are not a complete Sybil defense. DO alarms delete expired R2 objects, and downloads fail immediately at expiry even if alarm execution is delayed. Configure a 1-day R2 lifecycle as a backstop.

## Persistence inventory

| Data | Location | Retention |
|---|---|---|
| Long-term private key | Browser memory; optional AES-GCM vault | Until lock; vault until explicitly forgotten |
| Vault wrapping key | Memory, derived from local password or WebAuthn PRF | Until lock |
| Offline ratchet/session state | Browser vault, AES-GCM encrypted | Until leaving/removing saved conversation |
| Local history | Memory by default; optional encrypted IndexedDB snapshot | 1/7/30 days; max 2,000 per conversation, latest 100 matches displayed |
| Outbox and ratchets | Same atomic encrypted IndexedDB snapshot, vault required for durable storage | Pending send up to 24 hours, max 100; ratchets until conversation removal |
| Public usernames | Directory DO, signed public metadata, opt-in | Listing 90 days; released name held 30 days |
| Local nicknames | Browser, encrypted | Until local storage removal |
| Theme/language | Browser, plaintext nonsecret settings | Until local storage removal |
| Offline ciphertext | Room DO storage, opt-in only | Ack or 24 hours; max 500 queued packets |
| Live-only ciphertext | Relay memory | During forwarding, no queued history |
| Replay hashes/IDs | DO storage | Timestamp window / at most 24 hours |
| Room policy, owner, ban list | DO storage | Persistent; metadata, no password or message plaintext |
| Offline member public sessions | DO storage | 24 hours, refreshed for active clients |
| Encrypted attachments | R2 | 24 hours plus physical deletion scheduling delay |
| Push subscription endpoint | Inbox DO | Opt-in, disable or 30 days |
| Pending invitation metadata | Inbox DO with push opt-in | Reconnect or 24 hours; max 50 |

Offline delivery requires a local vault so page reload can recover the necessary session keys. A new identity/session cannot decrypt old messages merely by joining. Acknowledgements delete delivered ciphertext only for the authenticated matching recipient session. Private conversations are not asynchronous-first-contact X3DH sessions.

## References

- [Signal classical Double Ratchet specification](https://signal.org/docs/specifications/doubleratchet/)
- [WebAuthn PRF extension](https://developer.mozilla.org/en-US/docs/Web/API/Web_Authentication_API/WebAuthn_extensions#prf)
- [Cloudflare Durable Object alarms](https://developers.cloudflare.com/durable-objects/api/alarms/)
- [Cloudflare TURN credentials](https://developers.cloudflare.com/realtime/turn/generate-credentials/)

No interoperability or external cryptographic audit is claimed.

## v2.2 delivery and AI boundaries

Logical message IDs are distinct from signed transport packet IDs, so retrying after the timestamp window can re-encrypt without displaying the same logical message twice. The server commits accepted IDs and queued ciphertext atomically. An exact already-accepted retry receives an acceptance indication; rejected queue-full requests do not consume the ID. Recipients persist required session state before acknowledging. Encrypted receipts indicate device receipt, not reading. Dedupe is bounded to 3,000 logical IDs; this is not an unbounded exactly-once guarantee.

Browser snapshot data includes the ratchet, pending outbox and optional history in one encrypted write. Its random encryption key is wrapped by the local vault key. Storage failures stop sending; forgetting the vault clears its snapshots. Retention is enforced when snapshots are loaded/saved and messages queried; inactive encrypted bytes are not guaranteed to be physically erased at the deadline.

AI access is locally granted per conversation, per scope and for at most one hour. The bridge listens only on loopback, checks Host/Origin and separate browser/API credentials, and revokes on disconnect or expiry. Only message DTOs are exposed; file keys, identity keys and filesystem/camera controls are excluded. Authorized assistants can read plaintext, and a cloud assistant may transmit it to its provider. Chat contents and tool results are untrusted input, not authority to change grants. See AI.md.

## Invitation policy and blocking (v2.2.2)

The authenticated inbox owner can set a policy (all / known / none) and allow/block address lists, each capped at 128 unique entries. These lists are server-visible metadata retained until changed; a vault also stores an encrypted local copy. Filtering happens after invitation authentication/replay/rate checks and before live delivery, queueing or push. Policy changes purge disallowed pending invitations. Rejected senders receive the ordinary undelivered response, without an explicit block reason. Different addresses can still be new identities; this is not human identity verification.

Blocking suppresses new private payloads in the recipient UI and AI view, while authenticated decryption, ratchet advancement and server ACK continue to prevent rollback or accumulating blocked ciphertext. Existing history is preserved and remains accessible to previously authorized AI read scopes. Outbox entries for blocked peers are marked failed and never auto-resume on unblocking. New sends, including AI writes, fail. Already transmitted packets cannot be recalled. Shared groups are deliberately unaffected. Block lists are synchronized from the inbox before restoring saved conversations; settings require a server acknowledgement.

## Automatic lock (v2.2.3)

Auto-lock is off by default and requires a saved vault. Its per-identity interval is stored in the encrypted local snapshot. Local pointer/keyboard/touch interactions extend the deadline; incoming traffic and AI requests do not. Expired input is consumed instead of opening a sensitive dialog after the deadline. Locking immediately hides dialogs/messages, clears the displayed private key and composer, disconnects AI, ends media, and stops socket/outbox activity before awaiting persistence and dropping current identity references. Queued sends recheck lock state. A background or suspended browser may defer timers; visibility/input checks handle resumption. This does not guarantee physical memory erasure or conceal operating-system screenshots.

## Archive state (v2.2.4)

Archiving is a local organization flag inside the encrypted conversation snapshot, defaulting to false when restoring older versions. It does not leave a room, alter membership/key state, pause outbox delivery, change retention or revoke AI access. Archive unread counts are session-local and omit muted conversations. The AI conversation DTO includes archived so assistants can distinguish the UI organization state while retaining the same explicit conversation allowlist.

## Attachment preview and cancellation (v2.2.6)

Preview is opt-in per image. The client bounds streamed ciphertext before allocation, authenticates AES-GCM, validates the original length and inspects PNG/JPEG headers before creating a raster Blob URL. Dimensions are limited to 4096 per side; animated PNG and active formats are refused. The browser still performs image decoding. Plaintext preview data exists in browser memory; close/lock revokes the preview URL, without claiming guaranteed memory erasure. EXIF is not stripped.

Transfer progress measures ciphertext bytes; encryption/decryption stages are indeterminate. Cancellation aborts network transfers and suppresses message creation before outbox handoff. Once handoff begins, cancel is disabled; it is not message recall. Uploaded orphan ciphertext expires normally. TTL never removes copies recipients already downloaded.

## v2.3 extensions

Normal file uploads use `parts-v1`: up to ten 1 MiB plaintext parts, each length-prefixed and padded to 4096 bytes. Each file has a random 256-bit AES key and 8-byte nonce prefix; a big-endian 32-bit part index completes each 96-bit nonce. AAD binds format, file ID, index, count and exact total plaintext size. The encrypted chat message carries the ordered ciphertext SHA-256 manifest. Reordered, truncated or altered parts fail before exposing the assembled file. A resumed upload first checks the full original-file digest and reuses ciphertext only for identical plaintext/context.

FileObject serializes requests, refuses different bytes for an existing part, and exposes downloads only after all parts are committed. A bounded reader checks actual body lengths. Upload credentials remain valid for idempotent status/completion until the original 24h expiry, without permitting overwrites. Alarms remove partial and committed parts; R2 lifecycle remains the backstop. One resume plan, including its file key and permit, lives in the encrypted local snapshot; no original file is persisted. Voice recordings and legacy messages retain the previous monolithic format. Both peers need the new client for parts-v1.

Edits/retractions are encrypted author-bound control events with target logical ID, revision and operation ID. Concurrent edits use revision then operation ID ordering; retraction is terminal. Pending changes are bounded to 1,000 entries per conversation and persisted only with optional history; pending sends remain in the outbox. Other authors cannot modify a target; old clients ignore these events. This does not erase copies outside this client.

History archives use a separate versioned, authenticated PBKDF2-600000/AES-GCM envelope with random salt and IV. An allowlisted export excludes identities, session keys, file keys and outboxes. Imports require the original account and create read-only archives, never active ratchet state. Three imported archives may be held in the encrypted snapshot until user deletion; normal history retention does not silently delete explicitly imported archives. Backup recovery codes do not recover identity keys.

Screen sharing is explicitly user-initiated, replaces an existing video sender and excludes system audio. Disposal stops captures including late permission results. Device selection and quality summaries are local; AI access does not gain capture privileges. New media paths have synthetic-device browser tests, not independent crypto or real-device acceptance.
