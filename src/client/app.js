// KeyChat 浏览器端：私钥登录、群聊 / 私聊、端到端加密
// 聊天内容只存在这个分页的内存里，不写进 localStorage，也不送到服务器保存。
import { signPersonal, recoverPersonal, addressFromPub, isAddress, toChecksum } from '../shared/eth.js';
import { loginMessage, msgMessage, inviteMessage, LIMITS } from '../shared/protocol.js';
import { roomIdOf, dmRoomIdOf, roomKey, dmKey, encrypt, decrypt, newPrivateKey, normalizePriv, accountOf } from './crypto.js';

const $ = (s) => document.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const short = (a) => a.slice(0, 6) + '…' + a.slice(-4);
const wsBase = () => (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host;

const S = {
  priv: null, me: null,          // 目前登录的私钥与帐户
  convs: new Map(),              // 会话：id → Conv
  active: null,                  // 目前显示的会话 id
  inbox: null,                   // 收件箱连线
  names: new Map()               // 我给地址取的备注（只在内存）
};

/* ========================= 登录 ========================= */
const KEY_STORE = 'keychat.priv';

function savedKey() {
  return sessionStorage.getItem(KEY_STORE) || localStorage.getItem(KEY_STORE);
}

function showLogin() {
  $('#login').hidden = false;
  $('#app').hidden = true;
}

function login(privHex, remember) {
  S.priv = normalizePriv(privHex);
  S.me = accountOf(S.priv);
  sessionStorage.setItem(KEY_STORE, S.priv);
  if (remember) localStorage.setItem(KEY_STORE, S.priv); else localStorage.removeItem(KEY_STORE);
  $('#login').hidden = true;
  $('#app').hidden = false;
  $('#meAddr').textContent = S.me.address;
  $('#meIcon').src = identicon(S.me.address);
  connectInbox();
  const hashRoom = decodeURIComponent(location.hash.slice(1));
  if (hashRoom.startsWith('dm:') && isAddress(hashRoom.slice(3))) openDM(toChecksum(hashRoom.slice(3)));
  else if (hashRoom) openRoom(hashRoom, '');
  else renderAll();
}

function logout() {
  for (const c of S.convs.values()) c.close();
  S.convs.clear();
  if (S.inbox) S.inbox.close();
  S.priv = null; S.me = null; S.active = null;
  sessionStorage.removeItem(KEY_STORE);
  localStorage.removeItem(KEY_STORE);
  $('#privInput').value = '';
  showLogin();
}

/* ========================= 连线（自动重连 + 签名登录） ========================= */
class Socket {
  constructor(path, handlers) {
    this.path = path; this.h = handlers; this.retry = 0; this.closed = false;
    this.open();
  }
  open() {
    const ws = new WebSocket(wsBase() + this.path);
    this.ws = ws;
    ws.onmessage = (e) => {
      let d; try { d = JSON.parse(e.data); } catch { return; }
      if (d.t === 'challenge') {
        // 对服务器给的一次性随机数签名（核对网域，避免被别的网站骗签）
        if (d.host !== location.host) { ws.close(); return; }
        ws.send(JSON.stringify({ t: 'auth', address: S.me.address, sig: signPersonal(loginMessage(d.host, d.channel, d.nonce), S.priv) }));
        return;
      }
      if (d.t === 'ready') this.retry = 0;
      this.h.onData(d);
    };
    ws.onopen = () => this.h.onState && this.h.onState('connecting');
    ws.onclose = () => {
      this.h.onState && this.h.onState('offline');
      if (this.closed) return;
      const wait = Math.min(15000, 800 * Math.pow(2, this.retry++));
      setTimeout(() => !this.closed && this.open(), wait);
    };
  }
  send(obj) { if (this.ws && this.ws.readyState === 1) { this.ws.send(JSON.stringify(obj)); return true; } return false; }
  close() { this.closed = true; try { this.ws.close(); } catch { /* 已关闭 */ } }
}

/* ========================= 会话 ========================= */
class Conv {
  constructor(o) {
    Object.assign(this, o);       // id, kind('room'|'dm'), title, roomId, peer, key
    this.msgs = [];
    this.members = new Map();     // address → pubkey
    this.unread = 0;
    this.state = 'connecting';
    this.sock = new Socket('/api/room/' + this.roomId + '/ws', {
      onData: (d) => this.onData(d),
      onState: (s) => { if (s === 'offline') { this.state = 'offline'; render(); } }
    });
  }
  async onData(d) {
    if (d.t === 'ready') {
      this.state = 'online';
      this.members.clear();
      for (const m of d.members) this.addMember(m.address, m.pubkey);
      await this.ensureDMKey();
      render();
    } else if (d.t === 'join') {
      if (!this.members.has(d.address)) this.sys(short(d.address) + ' 进来了');
      this.addMember(d.address, d.pubkey);
      await this.ensureDMKey();
      render();
    } else if (d.t === 'leave') {
      this.members.delete(d.address);
      this.sys(short(d.address) + ' 离开了');
      render();
    } else if (d.t === 'msg') {
      await this.onMsg(d);
    } else if (d.t === 'error') {
      this.sys('服务器：' + d.error);
      render();
    }
  }
  addMember(address, pubkey) {
    // 自己核对：公钥算出来的地址必须等于声称的地址（服务器无法掉包）
    try { if (addressFromPub(pubkey) !== address) return; } catch { return; }
    this.members.set(address, pubkey);
  }
  async ensureDMKey() {
    if (this.kind !== 'dm' || this.key) return;
    const pub = this.members.get(this.peer);
    if (!pub) return;
    this.key = await dmKey(S.priv, pub, this.roomId);
    this.peerPub = pub;
    this.sys('已和对方建立端到端加密（密钥由双方私钥协商，服务器无法解密）');
  }
  async onMsg(d) {
    // 1. 验证签名：发送者真的是 from
    let ok = false;
    try { ok = recoverPersonal(msgMessage(this.roomId, d.ts, d.iv, d.ct), d.sig).address === d.from; } catch { ok = false; }
    if (!ok) return;
    // 2. 解密
    if (!this.key) { this.push({ from: d.from, ts: d.ts, text: '（无法解密：还没有和对方建立密钥）', bad: true }); return; }
    let text;
    try { text = await decrypt(this.key, d.iv, d.ct, this.roomId); } catch { this.push({ from: d.from, ts: d.ts, text: '（无法解密：密码不同？）', bad: true }); return; }
    this.push({ from: d.from, ts: d.ts, text, verified: true });
  }
  push(m) {
    this.msgs.push(m);
    if (this.msgs.length > 500) this.msgs.shift();   // 内存里最多保留 500 则
    if (S.active !== this.id && m.from !== (S.me && S.me.address)) this.unread++;
    render();
    if (document.hidden && m.from !== S.me.address) notifyTitle();
  }
  sys(text) { this.msgs.push({ sys: true, text, ts: Date.now() }); }
  async send(text) {
    if (!this.key) { this.sys('对方还没上线，暂时无法建立加密，消息没有送出。'); render(); return false; }
    if (text.length > LIMITS.maxPlain) { this.sys('消息太长了'); render(); return false; }
    const { iv, ct } = await encrypt(this.key, text, this.roomId);
    const ts = Date.now();
    const sig = signPersonal(msgMessage(this.roomId, ts, iv, ct), S.priv);
    if (!this.sock.send({ t: 'msg', iv, ct, ts, sig })) { this.sys('连线中断，消息没有送出'); render(); return false; }
    return true;
  }
  close() { this.sock.close(); }
}

async function openRoom(name, password) {
  name = name.trim().slice(0, 64);
  if (!name) return;
  const roomId = roomIdOf(name, password);
  const id = 'room:' + roomId;
  if (!S.convs.has(id)) {
    const key = await roomKey(name, password);
    const c = new Conv({ id, kind: 'room', title: name, locked: !!password, roomId, key });
    c.sys(password ? '私密房间：消息用「房间名 + 密码」加密，只有知道密码的人能解开。' : '公开房间：知道房间名的人都能加入并解开消息。要隐私请加上密码。');
    S.convs.set(id, c);
  }
  activate(id);
  if (!password) history.replaceState(null, '', '#' + encodeURIComponent(name));
}

async function openDM(peer, silent) {
  peer = toChecksum(peer);
  if (peer === S.me.address) { toast('不能和自己私聊'); return; }
  const roomId = dmRoomIdOf(S.me.address, peer);
  const id = 'dm:' + roomId;
  if (!S.convs.has(id)) {
    const c = new Conv({ id, kind: 'dm', title: peer, peer, roomId, key: null });
    c.sys('一对一私聊：对方上线后会自动用双方私钥协商出加密密钥。');
    S.convs.set(id, c);
    if (!silent) invite(peer, c);
  }
  activate(id);
}

/** 通知对方：签名后送到对方的收件箱（对方不在线就丢弃） */
async function invite(peer, conv) {
  const ts = Date.now();
  const sig = signPersonal(inviteMessage(S.me.address, peer, ts), S.priv);
  try {
    const r = await fetch('/api/inbox/' + peer + '/ping', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from: S.me.address, to: peer, ts, sig }) });
    const j = await r.json();
    conv.sys(j.delivered ? '已通知对方。' : '对方目前不在线（不在线的人收不到通知，也不会留言）。');
  } catch { conv.sys('通知送不出去。'); }
  render();
}

function activate(id) {
  S.active = id;
  const c = S.convs.get(id);
  if (c) c.unread = 0;
  renderAll();
  $('#text').focus();
  document.body.classList.add('chatting');
}

function closeConv(id) {
  const c = S.convs.get(id);
  if (!c) return;
  c.close();
  S.convs.delete(id);
  if (S.active === id) S.active = S.convs.size ? [...S.convs.keys()][0] : null;
  renderAll();
}

/* ========================= 收件箱 ========================= */
function connectInbox() {
  S.inbox = new Socket('/api/inbox/' + S.me.address + '/ws', {
    onData: (d) => {
      if (d.t !== 'invite') return;
      let ok = false;
      try { ok = recoverPersonal(inviteMessage(d.from, S.me.address, d.ts), d.sig).address === d.from; } catch { ok = false; }
      if (!ok) return;
      showInvite(d.from);
    }
  });
}

function showInvite(from) {
  const id = 'dm:' + dmRoomIdOf(S.me.address, from);
  if (S.convs.has(id)) { toast(short(from) + ' 也打开了和你的私聊'); return; }
  const box = el('div', 'invite');
  const img = el('img'); img.src = identicon(from); img.alt = '';
  box.append(img, el('span', null, short(from) + ' 想和你私聊'));
  const yes = el('button', 'btn small', '接受');
  const no = el('button', 'btn small ghost', '忽略');
  yes.onclick = () => { box.remove(); openDM(from, true); };
  no.onclick = () => box.remove();
  box.append(yes, no);
  $('#invites').append(box);
  notifyTitle();
}

/* ========================= 画面 ========================= */
let renderQueued = false;
function render() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; renderAll(); });
}

function renderAll() {
  if (!S.me) return;
  // 会话列表
  const list = $('#convs');
  list.textContent = '';
  for (const c of S.convs.values()) {
    const item = el('button', 'conv' + (c.id === S.active ? ' active' : ''));
    const img = el('img'); img.alt = ''; img.src = c.kind === 'dm' ? identicon(c.peer) : identicon(c.roomId);
    const t = el('span', 'ctitle', c.kind === 'dm' ? (S.names.get(c.peer) || short(c.peer)) : '#' + c.title);
    item.append(img, t);
    if (c.locked) item.append(el('span', 'tag', '密码'));
    if (c.kind === 'dm') item.append(el('span', 'tag', '私聊'));
    if (c.unread) item.append(el('span', 'badge', String(c.unread)));
    item.onclick = () => activate(c.id);
    list.append(item);
  }
  // 聊天区
  const c = S.convs.get(S.active);
  $('#empty').hidden = !!c;
  $('#chat').hidden = !c;
  if (!c) return;
  $('#chatTitle').textContent = c.kind === 'dm' ? c.peer : '#' + c.title;
  const status = c.state !== 'online' ? '连线中…' : c.kind === 'dm' ? (c.key ? '端到端加密 · 对方' + (c.members.has(c.peer) ? '在线' : '离线') : '等待对方上线') : `端到端加密 · ${c.members.size} 人在线`;
  $('#chatStatus').textContent = status;
  $('#chatStatus').className = 'status ' + (c.key && c.state === 'online' ? 'ok' : 'wait');
  // 消息
  const box = $('#msgs');
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  box.textContent = '';
  for (const m of c.msgs) {
    if (m.sys) { box.append(el('div', 'sys', m.text)); continue; }
    const mine = m.from === S.me.address;
    const row = el('div', 'msg' + (mine ? ' mine' : '') + (m.bad ? ' bad' : ''));
    const img = el('img', 'avatar'); img.src = identicon(m.from); img.alt = '';
    img.title = m.from;
    img.onclick = () => { if (!mine) openDM(m.from); };
    const body = el('div', 'body');
    const head = el('div', 'head');
    head.append(el('b', null, mine ? '我' : (S.names.get(m.from) || short(m.from))), el('time', null, new Date(m.ts).toLocaleTimeString()));
    if (m.verified) { const v = el('span', 'verified', '签名已验证'); v.title = '这则消息由 ' + m.from + ' 的私钥签名'; head.append(v); }
    body.append(head, el('div', 'text', m.text));
    row.append(img, body);
    box.append(row);
  }
  if (atBottom) box.scrollTop = box.scrollHeight;
  // 成员
  const mem = $('#members');
  mem.textContent = '';
  for (const addr of c.members.keys()) {
    const it = el('button', 'member');
    const img = el('img'); img.src = identicon(addr); img.alt = '';
    it.append(img, el('span', null, addr === S.me.address ? short(addr) + '（我）' : short(addr)));
    it.title = addr;
    if (addr !== S.me.address) it.onclick = () => openDM(addr);
    mem.append(it);
  }
  $('#send').disabled = !(c.key && c.state === 'online');
}

/** 由地址产生对称的小方块头像（不依赖外部服务） */
const iconCache = new Map();
function identicon(seed) {
  if (iconCache.has(seed)) return iconCache.get(seed);
  const h = seed.toLowerCase().replace(/^0x/, '');
  const n = (i) => parseInt(h[i % h.length], 16);
  const cv = document.createElement('canvas');
  cv.width = cv.height = 40;
  const g = cv.getContext('2d');
  g.fillStyle = `hsl(${(n(0) * 16 + n(1)) * 1.4},45%,92%)`;
  g.fillRect(0, 0, 40, 40);
  g.fillStyle = `hsl(${(n(2) * 16 + n(3)) * 1.4},65%,45%)`;
  for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) {
    if (n(4 + y * 3 + x) % 2) { g.fillRect(4 + x * 6.4, 4 + y * 6.4, 6.4, 6.4); g.fillRect(4 + (4 - x) * 6.4, 4 + y * 6.4, 6.4, 6.4); }
  }
  const url = cv.toDataURL();
  iconCache.set(seed, url);
  return url;
}

function toast(text) {
  const t = el('div', 'toast', text);
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
}

let titleBlink = null;
function notifyTitle() {
  if (titleBlink) return;
  const base = document.title;
  let on = false;
  titleBlink = setInterval(() => { document.title = (on = !on) ? '● 新消息' : base; }, 1000);
  const stop = () => { clearInterval(titleBlink); titleBlink = null; document.title = base; document.removeEventListener('visibilitychange', stop); };
  document.addEventListener('visibilitychange', stop);
}

/* ========================= 事件 ========================= */
function bind() {
  $('#genBtn').onclick = () => {
    const k = newPrivateKey();
    $('#privInput').value = k;
    $('#genNote').hidden = false;
    $('#genAddr').textContent = accountOf(k).address;
  };
  $('#loginForm').onsubmit = (e) => {
    e.preventDefault();
    try { login($('#privInput').value, $('#remember').checked); } catch (err) { $('#loginErr').textContent = err.message; }
  };
  $('#showKey').onclick = () => {
    const p = $('#privInput');
    p.type = p.type === 'password' ? 'text' : 'password';
  };
  $('#logout').onclick = logout;
  $('#copyAddr').onclick = () => { navigator.clipboard.writeText(S.me.address); toast('地址已复制'); };
  $('#backupKey').onclick = () => {
    const box = $('#keyBox');
    box.hidden = !box.hidden;
    box.textContent = box.hidden ? '' : S.priv;
  };
  $('#roomForm').onsubmit = (e) => {
    e.preventDefault();
    openRoom($('#roomName').value, $('#roomPass').value);
    $('#roomName').value = ''; $('#roomPass').value = '';
  };
  $('#dmForm').onsubmit = (e) => {
    e.preventDefault();
    const a = $('#dmAddr').value.trim();
    if (!isAddress(a)) { toast('请输入 0x 开头的 40 位地址'); return; }
    openDM(a);
    $('#dmAddr').value = '';
  };
  $('#sendForm').onsubmit = async (e) => {
    e.preventDefault();
    const c = S.convs.get(S.active);
    const t = $('#text');
    const text = t.value.trim();
    if (!c || !text) return;
    if (await c.send(text)) t.value = '';
    t.focus();
  };
  $('#text').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#sendForm').requestSubmit(); }
  });
  $('#leave').onclick = () => closeConv(S.active);
  $('#toggleMembers').onclick = () => document.body.classList.toggle('show-members');
  $('#back').onclick = () => document.body.classList.remove('chatting');
}

bind();
const k = savedKey();
if (k) { try { login(k, !!localStorage.getItem(KEY_STORE)); } catch { showLogin(); } } else showLogin();
