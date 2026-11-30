import { random, b64, unb64, slowKey, kdf, aesKey, enc, encrypt, decrypt, normalizePriv, digest } from './crypto.js';
const STORE = 'keychat.v2.vault';
const STATE = 'keychat.v2.state';
export async function passwordWrap(password, salt) {
  if ([...password].length < 12) throw new Error('Local password must have at least 12 characters');
  const raw = await slowKey(password, salt); const key = await aesKey(raw); raw.fill(0); return key;
}
async function prf(credentialId, salt) {
  const credential = await navigator.credentials.get({ publicKey: { challenge: random(32), rpId: location.hostname, userVerification: 'required', allowCredentials: [{ type: 'public-key', id: unb64(credentialId) }], extensions: { prf: { eval: { first: unb64(salt) } } } } });
  const output = credential?.getClientExtensionResults()?.prf?.results?.first;
  if (!output) throw new Error('Passkey PRF is not supported. Use a local password.');
  const raw = kdf(new Uint8Array(output), unb64(salt), 'vault-prf'); const key = await aesKey(raw); raw.fill(0); return key;
}
export async function createVault(priv, mode, password) {
  const salt = b64(random(32)); let key, credentialId;
  if (mode === 'passkey') {
    if (!window.PublicKeyCredential) throw new Error('Passkeys are not supported');
    const credential = await navigator.credentials.create({ publicKey: { rp: { name: 'KeyChat', id: location.hostname }, user: { id: random(32), name: 'KeyChat-' + digest(priv).slice(0,8), displayName: 'KeyChat local key' }, challenge: random(32), pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' }, extensions: { prf: {} } } });
    if (!credential?.getClientExtensionResults()?.prf?.enabled) throw new Error('Passkey PRF is not supported. Use a local password.');
    credentialId = b64(new Uint8Array(credential.rawId)); key = await prf(credentialId, salt);
  } else key = await passwordWrap(password, unb64(salt));
  const sealed = await encrypt(key, normalizePriv(priv), 'keychat-v2/local-identity');
  localStorage.setItem(STORE, JSON.stringify({ v: 2, mode, salt, credentialId: credentialId || null, ...sealed }));
  localStorage.removeItem(STATE); return key;
}
export function vaultInfo() { try { return JSON.parse(localStorage.getItem(STORE)); } catch { return null; } }
export async function unlockVault(password) {
  const v = vaultInfo(); if (v?.v !== 2 || !['password','passkey'].includes(v.mode)) throw new Error('No valid vault');
  const key = v.mode === 'passkey' ? await prf(v.credentialId, v.salt) : await passwordWrap(password, unb64(v.salt));
  const priv = normalizePriv(await decrypt(key, v.iv, v.ct, 'keychat-v2/local-identity'));
  return { priv, key };
}
export async function saveState(key, value) {
  if (!key) return;
  localStorage.setItem(STATE, JSON.stringify(await encrypt(key, JSON.stringify(value), 'keychat-v2/local-state')));
}
export async function loadState(key) {
  const s = localStorage.getItem(STATE); if (!s || !key) return null;
  const d = JSON.parse(s); return JSON.parse(await decrypt(key, d.iv, d.ct, 'keychat-v2/local-state'));
}
export function forgetVault() { localStorage.removeItem(STORE); localStorage.removeItem(STATE); }
// Never import a legacy plaintext key silently; offer the user an explicit migration.
export function legacyKey() { return localStorage.getItem('keychat.priv') || sessionStorage.getItem('keychat.priv'); }
export function removeLegacy() { localStorage.removeItem('keychat.priv'); sessionStorage.removeItem('keychat.priv'); }
