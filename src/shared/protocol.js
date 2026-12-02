export const VERSION = 2;
export const LIMITS = Object.freeze({ maxFrame: 65536, maxCipher: 48000, maxPlain: 12000, maxSockets: 32, maxSkewMs: 120000, burst: 64, perSecond: 5, ttl: 86400000, maxHistory: 500, maxSkip: 200, maxFile: 10 * 1024 * 1024 });
export function canonical(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
}
export const signedText = (purpose, host, channel, value) => `KeyChat v2 / ${purpose}\n${host}\n${channel}\n${canonical(value)}`;
export const loginMessage = (host, channel, nonce, hello) => signedText('login', host, channel, { nonce, hello });
export const helloMessage = (host, channel, hello) => signedText('session', host, channel, hello);
export const packetMessage = (host, room, packet) => { const { sig, ...body } = packet; return signedText('packet', host, room, body); };
export const inviteMessage = (host, body) => signedText('invite', host, body.to, body);
export const fresh = (ts, now = Date.now()) => Number.isSafeInteger(ts) && Math.abs(now - ts) <= LIMITS.maxSkewMs;
export const idOK = s => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
export const sidOK = s => typeof s === 'string' && /^[0-9a-f]{32}$/.test(s);
export function validPacket(d) {
  return d?.v === VERSION && d.t === 'packet' && sidOK(d.id) && sidOK(d.sid) &&
    ['key', 'group', 'dm', 'control'].includes(d.kind) && typeof d.from === 'string' &&
    (d.to === null || typeof d.to === 'string') && typeof d.sig === 'string' && d.sig.length === 132 &&
    d.header && typeof d.header === 'object' && !Array.isArray(d.header) &&
    typeof d.iv === 'string' && /^[A-Za-z0-9+/]{16}$/.test(d.iv) &&
    typeof d.ct === 'string' && d.ct.length <= LIMITS.maxCipher && /^[A-Za-z0-9+/]+={0,2}$/.test(d.ct);
}

export const profileMessage = (host,profile) => signedText('public-profile',host,'directory',profile);
