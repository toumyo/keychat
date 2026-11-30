// KeyChat 服务器（改自 cloudflare/workers-chat-demo）
//
// 与原版的差别：
// 1. 登录：不再输入昵称，而是用以太坊风格（secp256k1）私钥对服务器给的随机数做 personal_sign，
//    服务器由签名还原地址；私钥永远不离开浏览器。
// 2. 不存储任何聊天数据：拿掉了原版写进 Durable Object storage 的聊天纪录，
//    服务器只在内存里转发给「此刻在线」的人。离线的人收不到，重新整理就没了。
// 3. 端到端加密：消息在浏览器里用 AES-GCM 加密，服务器只看得到密文、房间的杂凑 ID 和发送者地址。
// 4. 每则消息都带发送者签名，服务器与接收者都会验证，无法冒充他人。
// 5. 收件箱：每个地址有一个只在内存中运作的「收件箱」，用来即时通知「某人想和你私聊」。
import { recoverPersonal, isAddress, toChecksum } from './shared/eth.js';
import { loginMessage, msgMessage, inviteMessage, LIMITS } from './shared/protocol.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.split('/').filter(Boolean);
    if (path[0] !== 'api') return env.ASSETS.fetch(request);
    try {
      // /api/room/<64 位十六进制房间 ID>/ws
      if (path[1] === 'room' && /^[0-9a-f]{64}$/.test(path[2] || '') && path[3] === 'ws') {
        const stub = env.ROOMS.get(env.ROOMS.idFromName('room:' + path[2]));
        return stub.fetch(withChannel(request, 'room:' + path[2]));
      }
      // /api/inbox/<地址>/ws 或 /api/inbox/<地址>/ping
      if (path[1] === 'inbox' && isAddress(path[2] || '') && (path[3] === 'ws' || path[3] === 'ping')) {
        const addr = toChecksum(path[2]);
        const stub = env.ROOMS.get(env.ROOMS.idFromName('inbox:' + addr.toLowerCase()));
        return stub.fetch(withChannel(request, 'inbox:' + addr, path[3]));
      }
      return json({ error: 'not found' }, 404);
    } catch (e) {
      return json({ error: 'server error' }, 500);
    }
  }
};

function withChannel(request, channel, action) {
  const u = new URL(request.url);
  u.searchParams.set('channel', channel);
  u.searchParams.set('action', action || 'ws');
  return new Request(u, request);
}

function json(obj, status) {
  return new Response(JSON.stringify(obj), { status: status || 200, headers: { 'content-type': 'application/json' } });
}

function randomNonce() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// =======================================================================================
// Channel：一个房间（群聊或私聊）或一个地址的收件箱。
// 只用 WebSocket Hibernation API；附件（attachment）里只放连线的身份资讯，不放任何消息。
export class Channel {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.buckets = new Map(); // 每条连线的限流桶（只在内存）
  }

  async fetch(request) {
    const url = new URL(request.url);
    const channel = url.searchParams.get('channel');
    const action = url.searchParams.get('action');

    if (action === 'ping') return this.handlePing(request, channel);

    if (request.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 400 });
    if (this.state.getWebSockets().length >= LIMITS.maxSockets) return new Response('channel full', { status: 429 });

    const pair = new WebSocketPair();
    const ws = pair[1];
    this.state.acceptWebSocket(ws);
    const nonce = randomNonce();
    ws.serializeAttachment({ channel, host: url.host, nonce, address: null, pubkey: null, since: Date.now() });
    ws.send(JSON.stringify({ t: 'challenge', nonce, channel, host: url.host }));
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws, raw) {
    const meta = ws.deserializeAttachment() || {};
    if (typeof raw !== 'string' || raw.length > LIMITS.maxFrame) return this.fail(ws, 'frame too large');
    let data;
    try { data = JSON.parse(raw); } catch { return this.fail(ws, 'bad json'); }

    // ---- 第一步：签名登录 ----
    if (!meta.address) {
      if (data.t !== 'auth' || typeof data.sig !== 'string' || !isAddress(data.address || '')) return this.fail(ws, 'auth required');
      let who;
      try { who = recoverPersonal(loginMessage(meta.host, meta.channel, meta.nonce), data.sig); } catch { return this.fail(ws, 'bad signature'); }
      // 签名还原出的地址必须等于声称的地址（签错内容会还原出别的地址）
      if (who.address !== toChecksum(data.address)) return this.fail(ws, 'bad signature');
      // 收件箱只能由地址本人连上
      if (meta.channel.startsWith('inbox:') && who.address.toLowerCase() !== meta.channel.slice(6).toLowerCase()) return this.fail(ws, 'not your inbox');
      meta.address = who.address;
      meta.pubkey = who.pubkey;
      meta.nonce = null; // 随机数只能用一次
      ws.serializeAttachment(meta);
      const members = this.members();
      ws.send(JSON.stringify({ t: 'ready', you: who.address, pubkey: who.pubkey, members }));
      if (meta.channel.startsWith('room:') && members.filter((m) => m.address === who.address).length === 1) {
        this.broadcast({ t: 'join', address: who.address, pubkey: who.pubkey }, ws);
      }
      return;
    }

    // ---- 之后：只转发加密消息 ----
    if (!meta.channel.startsWith('room:')) return; // 收件箱连线只接收通知
    if (data.t !== 'msg') return;
    if (!this.allow(ws)) { ws.send(JSON.stringify({ t: 'error', error: 'rate limited' })); return; }
    const { iv, ct, ts, sig } = data;
    if (typeof iv !== 'string' || typeof ct !== 'string' || typeof sig !== 'string' || !Number.isFinite(ts)) return;
    if (iv.length > 32 || ct.length > LIMITS.maxCipher) { ws.send(JSON.stringify({ t: 'error', error: 'message too long' })); return; }
    if (Math.abs(Date.now() - ts) > LIMITS.maxSkewMs) { ws.send(JSON.stringify({ t: 'error', error: 'clock skew' })); return; }
    // 验证发送者签名：只能用自己的私钥发言
    let who;
    try { who = recoverPersonal(msgMessage(meta.channel.slice(5), ts, iv, ct), sig); } catch { return; }
    if (who.address !== meta.address) return;
    this.broadcast({ t: 'msg', from: meta.address, iv, ct, ts, sig });
  }

  /** 私聊邀请：验证签名后，只转给此刻在线的收件人；不在线就丢弃（不存储） */
  async handlePing(request, channel) {
    if (request.method !== 'POST') return json({ error: 'method' }, 405);
    let body;
    try { body = await request.json(); } catch { return json({ error: 'bad json' }, 400); }
    const { from, to, ts, sig } = body || {};
    if (!isAddress(from || '') || !isAddress(to || '') || !Number.isFinite(ts) || typeof sig !== 'string') return json({ error: 'bad request' }, 400);
    if (toChecksum(to) !== channel.slice(6)) return json({ error: 'wrong inbox' }, 400);
    if (Math.abs(Date.now() - ts) > LIMITS.maxSkewMs) return json({ error: 'clock skew' }, 400);
    let who;
    try { who = recoverPersonal(inviteMessage(toChecksum(from), toChecksum(to), ts), sig); } catch { return json({ error: 'bad signature' }, 401); }
    if (who.address !== toChecksum(from)) return json({ error: 'bad signature' }, 401);
    // 同一个发送者对同一个收件箱的限流（内存）
    const key = 'ping:' + who.address;
    const last = this.buckets.get(key) || 0;
    if (Date.now() - last < 3000) return json({ error: 'rate limited' }, 429);
    this.buckets.set(key, Date.now());
    let delivered = 0;
    for (const ws of this.state.getWebSockets()) {
      const m = ws.deserializeAttachment();
      if (m && m.address) { try { ws.send(JSON.stringify({ t: 'invite', from: who.address, ts, sig })); delivered++; } catch { /* 连线已断 */ } }
    }
    return json({ delivered: delivered > 0 });
  }

  async webSocketClose(ws) { this.left(ws); }
  async webSocketError(ws) { this.left(ws); }

  left(ws) {
    const meta = ws.deserializeAttachment() || {};
    this.buckets.delete(ws);
    try { ws.close(1000, 'bye'); } catch { /* 已关闭 */ }
    if (!meta.address || !meta.channel || !meta.channel.startsWith('room:')) return;
    // 同一个地址可能开了好几个分页：最后一个离开才广播
    const still = this.state.getWebSockets().some((w) => w !== ws && (w.deserializeAttachment() || {}).address === meta.address);
    if (!still) this.broadcast({ t: 'leave', address: meta.address }, ws);
  }

  members() {
    const seen = new Map();
    for (const ws of this.state.getWebSockets()) {
      const m = ws.deserializeAttachment();
      if (m && m.address && !seen.has(m.address)) seen.set(m.address, { address: m.address, pubkey: m.pubkey });
    }
    return [...seen.values()];
  }

  broadcast(obj, except) {
    const s = JSON.stringify(obj);
    for (const ws of this.state.getWebSockets()) {
      if (ws === except) continue;
      const m = ws.deserializeAttachment();
      if (!m || !m.address) continue;
      try { ws.send(s); } catch { /* 连线已断，由 close 处理 */ }
    }
  }

  /** 每条连线的令牌桶限流：每秒补 1 个，最多 8 个 */
  allow(ws) {
    const now = Date.now();
    let b = this.buckets.get(ws);
    if (!b) { b = { tokens: LIMITS.burst, at: now }; this.buckets.set(ws, b); }
    b.tokens = Math.min(LIMITS.burst, b.tokens + (now - b.at) / 1000 * LIMITS.perSecond);
    b.at = now;
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }

  fail(ws, reason) {
    try { ws.send(JSON.stringify({ t: 'error', error: reason })); ws.close(1008, reason); } catch { /* 已关闭 */ }
  }
}
