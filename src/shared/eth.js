// 以太坊风格的 secp256k1 工具：服务器与浏览器共用
// - personal_sign（EIP-191）的消息杂凑
// - 由签名还原公钥与地址（服务器用来验证登录，浏览器用来验证每则消息的发送者）
import * as secp from '@noble/secp256k1';
import { keccak_256 } from '@noble/hashes/sha3';
import { hmac } from '@noble/hashes/hmac';
import { sha256 } from '@noble/hashes/sha256';

// noble 的同步签名需要提供 HMAC-SHA256
secp.etc.hmacSha256Sync = (k, ...m) => hmac(sha256, k, secp.etc.concatBytes(...m));

const enc = new TextEncoder();
export const hex = (b) => secp.etc.bytesToHex(b);
export const unhex = (h) => secp.etc.hexToBytes(h.startsWith('0x') ? h.slice(2) : h);

/** EIP-191：keccak256("\x19Ethereum Signed Message:\n" + 长度 + 消息) */
export function personalHash(message) {
  const m = enc.encode(message);
  const prefix = enc.encode('\x19Ethereum Signed Message:\n' + m.length);
  return keccak_256(secp.etc.concatBytes(prefix, m));
}

/** 由未压缩公钥算出 0x 地址（keccak256 后 20 字节，EIP-55 大小写校验） */
export function addressFromPub(pub) {
  const p = typeof pub === 'string' ? unhex(pub) : pub;
  const full = p.length === 65 ? p : secp.ProjectivePoint.fromHex(p).toRawBytes(false);
  const addr = hex(keccak_256(full.slice(1)).slice(-20));
  return toChecksum(addr);
}

export function toChecksum(addr) {
  const a = addr.toLowerCase().replace(/^0x/, '');
  const h = hex(keccak_256(enc.encode(a)));
  let out = '0x';
  for (let i = 0; i < 40; i++) out += parseInt(h[i], 16) >= 8 ? a[i].toUpperCase() : a[i];
  return out;
}

export function isAddress(s) { return /^0x[0-9a-fA-F]{40}$/.test(s); }

/** 用私钥做 personal_sign，回传 65 字节签名（r‖s‖v，v = 27/28）的 0x 十六进制 */
export function signPersonal(message, privHex) {
  const sig = secp.sign(personalHash(message), unhex(privHex));
  return '0x' + hex(sig.toCompactRawBytes()) + (27 + sig.recovery).toString(16);
}

/** 由 personal_sign 签名还原压缩公钥与地址；签名无效时丢出例外 */
export function recoverPersonal(message, sigHex) {
  const b = unhex(sigHex);
  if (b.length !== 65) throw new Error('bad signature length');
  let v = b[64];
  if (v >= 27) v -= 27;
  if (v !== 0 && v !== 1) throw new Error('bad recovery id');
  const sig = secp.Signature.fromCompact(b.slice(0, 64)).addRecoveryBit(v);
  if (sig.hasHighS()) throw new Error('high-s signature');
  const point = sig.recoverPublicKey(personalHash(message));
  return { pubkey: point.toHex(true), address: addressFromPub(point.toRawBytes(false)) };
}

export { secp };
