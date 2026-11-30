// 浏览器端加密：房间 ID、房间密钥、私聊密钥、AES-GCM 加解密
import { secp, hex, unhex, addressFromPub } from '../shared/eth.js';
import { sha256 } from '@noble/hashes/sha256';
import { hkdf } from '@noble/hashes/hkdf';

const enc = new TextEncoder();
const dec = new TextDecoder();

export const b64 = (u8) => btoa(String.fromCharCode(...u8));
export const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** 群聊房间 ID：房间名 + 密码的杂凑；服务器只看得到这个杂凑 */
export function roomIdOf(name, password) {
  return hex(sha256(enc.encode(`keychat-room\n${name}\n${password || ''}`)));
}

/** 私聊房间 ID：两个地址排序后的杂凑 */
export function dmRoomIdOf(a, b) {
  const [x, y] = [a.toLowerCase(), b.toLowerCase()].sort();
  return hex(sha256(enc.encode(`keychat-dm\n${x}\n${y}`)));
}

/** 群聊密钥：PBKDF2（房间名 + 密码）→ AES-256-GCM。没有密码的房间，知道房间名的人都能解开。 */
export async function roomKey(name, password) {
  const base = await crypto.subtle.importKey('raw', enc.encode(`${name}\n${password || ''}`), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('keychat-room-key-v1:' + name), iterations: 200000 },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** 私聊密钥：secp256k1 ECDH（我的私钥 × 对方公钥）→ HKDF-SHA256 → AES-256-GCM */
export async function dmKey(privHex, peerPubHex, roomId) {
  const shared = secp.getSharedSecret(unhex(privHex), unhex(peerPubHex), true).slice(1);
  const k = hkdf(sha256, shared, unhex(roomId), enc.encode('keychat-dm-v1'), 32);
  return crypto.subtle.importKey('raw', k, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** 加密：附加资料（AAD）绑定房间 ID，密文不能被搬到别的房间 */
export async function encrypt(key, text, roomId) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(roomId) }, key, enc.encode(text)));
  return { iv: b64(iv), ct: b64(ct) };
}

export async function decrypt(key, iv, ct, roomId) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv), additionalData: enc.encode(roomId) }, key, unb64(ct));
  return dec.decode(pt);
}

export function newPrivateKey() { return '0x' + hex(secp.utils.randomPrivateKey()); }

export function normalizePriv(s) {
  const h = s.trim().replace(/^0x/i, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(h)) throw new Error('私钥必须是 64 位十六进制');
  if (!secp.utils.isValidPrivateKey(h)) throw new Error('无效的私钥');
  return '0x' + h;
}

export function accountOf(privHex) {
  const pub = secp.getPublicKey(unhex(privHex), false);
  return { address: addressFromPub(pub), pubkey: hex(secp.getPublicKey(unhex(privHex), true)) };
}
