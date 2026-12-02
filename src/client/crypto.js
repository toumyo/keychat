import { secp, hex, unhex, addressFromPub } from '../shared/eth.js';
import { sha256 } from '@noble/hashes/sha256';
import { hkdf } from '@noble/hashes/hkdf';
import { hmac } from '@noble/hashes/hmac';
export const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });
export const random = n => crypto.getRandomValues(new Uint8Array(n));
export const randomId = () => hex(random(16));
export const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
export const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const digest = s => hex(sha256(typeof s === 'string' ? enc.encode(s) : s));
export const kdf = (secret, salt, info, length = 32) => hkdf(sha256, secret, salt, enc.encode('keychat-v2/' + info), length);
export const aesKey = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
export async function slowKey(password, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, base, 256));
}
export async function roomSecrets(name, password = '') {
  name = name.trim().normalize('NFC');
  if (!name || name.length > 64) throw new Error('Invalid room name');
  if (password && [...password].length < 12) throw new Error('Password must have at least 12 characters');
  const master = await slowKey(password, enc.encode('keychat-v2/room/' + name));
  const salt = sha256(enc.encode(name));
  const roomId = hex(kdf(master, salt, 'room-id'));
  const root = kdf(master, salt, 'room-auth');
  master.fill(0);
  return { roomId, root };
}
export const roomIdOf = async (name, pass) => (await roomSecrets(name, pass)).roomId;
export const dmRoomIdOf = (a, b) => digest('keychat-v2/dm/' + [a.toLowerCase(), b.toLowerCase()].sort().join('/'));
export function pad(text) {
  const bytes = enc.encode(text); const result = new Uint8Array(Math.ceil((bytes.length + 4) / 256) * 256);
  new DataView(result.buffer).setUint32(0, bytes.length); result.set(bytes, 4); return result;
}
export function unpad(bytes) {
  if (bytes.length < 256 || bytes.length % 256) throw new Error('Bad padding');
  const n = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0);
  if (n > bytes.length - 4 || bytes.subarray(n + 4).some(x => x !== 0)) throw new Error('Bad padding');
  return dec.decode(bytes.subarray(4, n + 4));
}
export async function encrypt(key, text, aad) {
  if (key instanceof Uint8Array) key = await aesKey(key);
  const iv = random(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, key, pad(text));
  return { iv: b64(iv), ct: b64(new Uint8Array(ct)) };
}
export async function decrypt(key, iv, ct, aad) {
  if (key instanceof Uint8Array) key = await aesKey(key);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv), additionalData: enc.encode(aad) }, key, unb64(ct));
  return unpad(new Uint8Array(pt));
}
export const newPrivateKey = () => '0x' + hex(secp.utils.randomPrivateKey());
export function normalizePriv(s) {
  const h = s.trim().replace(/^0x/i, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(h) || !secp.utils.isValidPrivateKey(h)) throw new Error('Invalid private key');
  return '0x' + h;
}
export function accountOf(priv) { const pubkey = hex(secp.getPublicKey(unhex(priv), true)); return { address: addressFromPub(pubkey), pubkey }; }
export const keypair = () => { const priv = newPrivateKey(); return { priv, pub: accountOf(priv).pubkey }; };
export const dh = (priv, pub) => secp.getSharedSecret(unhex(priv), unhex(pub), true).slice(1);
export function pairKey(local, peer, room, root = new Uint8Array(32)) {
  const shared = dh(local.priv, peer.epk);
  const context = [local.session, peer.session].sort().join('/');
  const key = kdf(shared, root, 'pair/' + room + '/' + context); shared.fill(0); return key;
}
export const chainStep = chain => ({ key: hmac(sha256, chain, new Uint8Array([1])), next: hmac(sha256, chain, new Uint8Array([2])) });
export function safetyCode(a, b) {
  const hash = sha256(enc.encode('keychat-v2/safety/' + [a, b].sort().join('/')));
  return Array.from({ length: 6 }, (_, i) => String(new DataView(hash.buffer).getUint32(i * 4) % 100000).padStart(5, '0')).join(' ');
}
