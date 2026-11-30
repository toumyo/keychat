// 端到端测试：用两个（加一个冒充者）模拟用户连到本机 wrangler dev
// 执行：npm run dev（另一个终端） → node test/e2e.mjs [http://localhost:8787]
import { signPersonal, recoverPersonal } from '../src/shared/eth.js';
import { loginMessage, msgMessage, inviteMessage } from '../src/shared/protocol.js';
import { roomIdOf, dmRoomIdOf, roomKey, dmKey, encrypt, decrypt, newPrivateKey, accountOf } from '../src/client/crypto.js';

const BASE = process.argv[2] || 'http://localhost:8787';
const WS = BASE.replace(/^http/, 'ws');
let fails = 0;
const ok = (name, cond, extra) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? ' — ' + extra : '')); if (!cond) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function client(priv, path, opts = {}) {
  return new Promise((resolve) => {
    const ws = new WebSocket(WS + path);
    const c = { ws, inbox: [], ready: null };
    ws.onmessage = (e) => {
      const d = JSON.parse(e.data);
      if (d.t === 'challenge') {
        const sig = opts.badSig ? signPersonal(loginMessage(d.host, d.channel, 'wrong'), priv) : signPersonal(loginMessage(d.host, d.channel, d.nonce), priv);
        ws.send(JSON.stringify({ t: 'auth', address: accountOf(priv).address, sig }));
        return;
      }
      if (d.t === 'ready') { c.ready = d; resolve(c); }
      c.inbox.push(d);
      if (d.t === 'error' && !c.ready) resolve(c);
    };
    ws.onclose = () => { c.closed = true; resolve(c); };
  });
}

const A = newPrivateKey(), B = newPrivateKey(), X = newPrivateKey();
const a = accountOf(A), b = accountOf(B), x = accountOf(X);

// ---- 群聊 ----
const name = 'test-' + Date.now(), pass = 'secret';
const rid = roomIdOf(name, pass);
const ca = await client(A, `/api/room/${rid}/ws`);
ok('A 用私钥签名登录，服务器还原出正确地址', ca.ready && ca.ready.you === a.address, ca.ready && ca.ready.you);
const cb = await client(B, `/api/room/${rid}/ws`);
ok('B 登录后看到成员 A（含公钥）', cb.ready && cb.ready.members.some((m) => m.address === a.address && m.pubkey === a.pubkey));
await sleep(200);
ok('A 收到 B 进入的通知', ca.inbox.some((d) => d.t === 'join' && d.address === b.address));

const key = await roomKey(name, pass);
const { iv, ct } = await encrypt(key, '你好，这是加密消息', rid);
const ts = Date.now();
ca.ws.send(JSON.stringify({ t: 'msg', iv, ct, ts, sig: signPersonal(msgMessage(rid, ts, iv, ct), A) }));
await sleep(300);
const got = cb.inbox.find((d) => d.t === 'msg');
ok('B 收到 A 的消息（服务器只转发密文）', !!got && got.from === a.address && got.ct === ct);
ok('B 验证签名并解密', !!got && recoverPersonal(msgMessage(rid, got.ts, got.iv, got.ct), got.sig).address === a.address && (await decrypt(key, got.iv, got.ct, rid)) === '你好，这是加密消息');
const wrongKey = await roomKey(name, 'other');
let wrongFailed = false;
try { await decrypt(wrongKey, got.iv, got.ct, rid); } catch { wrongFailed = true; }
ok('密码不同就解不开', wrongFailed);

// 冒充：B 用自己的连线送出 A 签名的消息 → 服务器应丢弃
const before = ca.inbox.filter((d) => d.t === 'msg').length;
const e2 = await encrypt(key, '冒充', rid); const ts2 = Date.now();
cb.ws.send(JSON.stringify({ t: 'msg', ...e2, ts: ts2, sig: signPersonal(msgMessage(rid, ts2, e2.iv, e2.ct), X) }));
await sleep(300);
ok('签名与连线身份不符的消息会被丢弃', ca.inbox.filter((d) => d.t === 'msg').length === before);

// 错误签名登录
const cx = await client(X, `/api/room/${rid}/ws`, { badSig: true });
ok('签错随机数无法登录', !cx.ready);

// 不存储：新加入的人看不到之前的消息
const cc = await client(X, `/api/room/${rid}/ws`);
await sleep(300);
ok('后来加入的人收不到历史消息（服务器不存储）', cc.ready && !cc.inbox.some((d) => d.t === 'msg'));

// ---- 收件箱与私聊 ----
const ib = await client(B, `/api/inbox/${b.address}/ws`);
ok('B 连上自己的收件箱', !!ib.ready);
const wrongInbox = await client(X, `/api/inbox/${b.address}/ws`);
ok('别人不能连 B 的收件箱', !wrongInbox.ready);
const its = Date.now();
const r = await fetch(`${BASE}/api/inbox/${b.address}/ping`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from: a.address, to: b.address, ts: its, sig: signPersonal(inviteMessage(a.address, b.address, its), A) }) });
const rj = await r.json();
await sleep(200);
ok('A 的私聊邀请送到在线的 B', rj.delivered && ib.inbox.some((d) => d.t === 'invite' && d.from === a.address));
const r2 = await fetch(`${BASE}/api/inbox/${b.address}/ping`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from: a.address, to: b.address, ts: its, sig: signPersonal(inviteMessage(a.address, b.address, its), X) }) });
ok('伪造签名的邀请被拒绝', r2.status === 401);

const dmId = dmRoomIdOf(a.address, b.address);
const da = await client(A, `/api/room/${dmId}/ws`);
const db = await client(B, `/api/room/${dmId}/ws`);
const bPub = db.ready.pubkey, aPub = db.ready.members.find((m) => m.address === a.address).pubkey;
const kA = await dmKey(A, bPub, dmId), kB = await dmKey(B, aPub, dmId);
const m = await encrypt(kA, '只有我们俩看得到', dmId);
ok('双方 ECDH 协商出相同的私聊密钥', (await decrypt(kB, m.iv, m.ct, dmId)) === '只有我们俩看得到');
const kX = await dmKey(X, aPub, dmId);
let xFailed = false;
try { await decrypt(kX, m.iv, m.ct, dmId); } catch { xFailed = true; }
ok('第三者解不开私聊', xFailed);

for (const c of [ca, cb, cc, ib, da, db]) c.ws.close();
console.log(fails ? `${fails} 项 FAIL` : 'ALL PASS');
process.exit(fails ? 1 : 0);
