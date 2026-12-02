# Security policy

Security fixes target the latest v2 release. v1 has known password-derivation, plaintext-key-storage and forward-secrecy limitations; it must not be used for sensitive conversations.

## Report a vulnerability privately

Use [GitHub's private vulnerability reporting](https://github.com/toumyo/keychat/security/advisories/new). The repository owner must enable this under **Settings → Code security → Private vulnerability reporting**. If that form is unavailable, open an issue containing **only a request for a private reporting channel**, without exploit details or secrets.

Include the affected commit/version, browser, reproduction using disposable test identities, expected/actual behavior, impact, and a minimal proof of concept. Do not send production private keys, room passwords, vault exports, push endpoints, or real conversation data. Do not test against other users or live deployments without permission.

Coordinate publication with the maintainer. This policy does not promise a bounty or a response deadline.

## Security boundaries

- v2 is a custom protocol inspired by the classical Double Ratchet and Sender Keys, not Signal-compatible and not independently audited. It does not implement Signal X3DH/PQXDH, MLS, or post-quantum security.
- Encryption at rest does not protect an unlocked browser from XSS, malicious extensions, a compromised operating system, or malicious JavaScript served by the deployment origin. CSP, sanitized Markdown, dependency checks and scoped storage reduce risk; they do not eliminate it.
- Room identifiers still allow offline password guessing, but each guess now requires PBKDF2-HMAC-SHA256 with 600,000 rounds. Use a strong, unique passphrase. Public rooms are not confidential against people who know the name.
- A compromised identity key alone does not reconstruct recorded v2 private-chat session keys. Active endpoint/session compromise, retained skipped keys, backups and previously decrypted plaintext have separate exposure. JavaScript cannot guarantee physical memory erasure.
- Verify safety numbers through a trusted external channel. Address-based cryptographic identity is not proof of a real person's identity.
- The relay still sees IP connections, participant identities, timestamps, approximate padded size, routing and membership. It can censor, reorder, drop traffic and misrepresent presence. Membership revocation relies on both an honest relay enforcing bans and clients rotating keys; already authorized members can leak plaintext or keys. A banned person who knows a group password can create a new identity: rotate the room password/create a new room when excluding a human rather than an address.
- Browser vault rollback or restoring an old snapshot is unsafe for ratchet continuity. Use one active tab/device per identity; reconnect with a fresh session if a backup was restored. Local vaults are device-specific and are not a multi-device synchronization system.
- Wallet login treats a deterministic personal-sign signature as secret key material. Anyone obtaining that exact signature can derive the chat identity. The prompt includes origin, wallet, purpose and an explicit warning, but a malicious signing prompt can copy it. Do not publish the signature. Back up the dedicated chat key; signatures may differ across wallet implementations. This is not XMTP's protocol.
- WebRTC is peer-to-peer DTLS-SRTP with encrypted, signed chat signaling and authenticated SDP fingerprints. TURN only relays encrypted media; this app does not introduce an SFU. Peers/relays may learn IP addresses. It is not end-to-end protection against compromised endpoints.

See [protocol details](docs/PROTOCOL.md) and [deployment guidance](docs/DEPLOYMENT.md).
