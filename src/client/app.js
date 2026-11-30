import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { signPersonal, recoverPersonal, addressFromPub, isAddress, toChecksum, hex, unhex } from '../shared/eth.js';
import { loginMessage, helloMessage, packetMessage, inviteMessage, canonical, fresh, validPacket, LIMITS } from '../shared/protocol.js';
import { roomSecrets, dmRoomIdOf, encrypt, decrypt, newPrivateKey, normalizePriv, accountOf, randomId, random, keypair, pairKey, safetyCode, kdf, enc } from './crypto.js';
import { DoubleRatchet, SenderChain } from './ratchet.js';
import { createVault, unlockVault, vaultInfo, saveState, loadState, legacyKey, removeLegacy, forgetVault } from './vault.js';
import { walletLogin, lookupENS, resolveENS } from './wallet.js';
import { uploadFile, downloadFile } from './files.js';
import { Calls } from './calls.js';
import { t, setLanguage, localize } from './i18n.js';
const $ = s=>document.querySelector(s);
const el = (tag,cls,text)=>{ const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const short = a=>a.slice(0,6)+'…'+a.slice(-4);
const S = { priv:null, me:null, vault:null, convs:new Map(), active:null, names:{}, ens:new Map(), inbox:null, config:null, save:Promise.resolve(), invites:new Set(), lock:null };
const nameOf = a=>S.names[a] || S.ens.get(a) || short(a);
function toast(text) { $('#notice').textContent = text; $('#notice').hidden = false; clearTimeout(toast.timer); toast.timer = setTimeout(()=>$('#notice').hidden = true,6000); }
const report = e=>toast(e?.message || String(e));
function run(fn) { return async e=>{ e?.preventDefault(); try { await fn(e); } catch (error) { report(error); } }; }
function avatar(address) { const e = el('span','avatar',address.slice(2,4).toUpperCase()); e.dataset.tone = String(parseInt(address.slice(2,4),16)%6); return e; }
async function human(action) {
  if (S.config.local) return '';
  if (!S.config.turnstile) throw new Error(t('Verification is not configured'));
  if (!window.turnstile) {
    await new Promise((resolve,reject)=>{ const script = document.createElement('script'); script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; script.onload = resolve; script.onerror = ()=>reject(new Error(t('Verification unavailable'))); document.head.append(script); });
  }
  const box = $('#challenge'); box.showModal();
  return new Promise((resolve,reject)=>{
    let widget;
    const done = (value,error)=>{ if (widget !== undefined) turnstile.remove(widget); box.close(); box.oncancel = null; error ? reject(error) : resolve(value); };
    box.oncancel = ()=>done(null,new Error(t('Cancelled')));
    widget = turnstile.render($('#challengeWidget'),{ sitekey:S.config.turnstile, action, callback:v=>done(v), 'error-callback':()=>done(null,new Error(t('Verification failed'))), 'expired-callback':()=>done(null,new Error(t('Verification expired'))) });
  });
}
function persist() {
  if (!S.priv) return Promise.resolve();
  const state = { address:S.me.address, names:S.names, convs:[...S.convs.values()].filter(c=>c.offline).map(c=>c.export()) };
  const key = S.vault;
  const namesKey = kdf(unhex(S.priv),enc.encode(S.me.address),'local-aliases');
  S.save = S.save.catch(()=>{}).then(async()=>{
    if (key) await saveState(key,state);
    localStorage.setItem('keychat.v2.aliases.'+state.address,JSON.stringify(await encrypt(namesKey,JSON.stringify(state.names),'aliases/'+state.address)));
  }); return S.save;
}
async function acquireIdentity(address) {
  if (!navigator.locks) return;
  let entered; const ready = new Promise((resolve,reject)=>{ entered = { resolve,reject }; });
  navigator.locks.request('keychat-v2-'+address,{ ifAvailable:true },async lock=>{
    if (!lock) { entered.reject(new Error(t('This identity is already open in another tab'))); return; }
    entered.resolve(); await new Promise(resolve=>S.lock = resolve);
  }).catch(entered.reject); await ready;
}
async function login(priv,key = null) {
  priv = normalizePriv(priv); const me = accountOf(priv); await acquireIdentity(me.address);
  let saved;
  try { saved = key ? await loadState(key) : null; if (saved && saved.address !== me.address) throw new Error('Vault identity mismatch'); }
  catch (error) { S.lock?.(); S.lock = null; throw error; }
  S.priv = priv; S.me = me; S.vault = key;
  $('#privInput').value = ''; $('#localPassword').value = ''; $('#login').hidden = true; $('#app').hidden = false;
  $('#meAddr').textContent = me.address; $('#meAvatar').replaceChildren(avatar(me.address));
  S.names = saved?.names || {};
  if (!saved) {
    const aliases = localStorage.getItem('keychat.v2.aliases.'+me.address);
    if (aliases) try { const d = JSON.parse(aliases); S.names = JSON.parse(await decrypt(kdf(unhex(priv),enc.encode(me.address),'local-aliases'),d.iv,d.ct,'aliases/'+me.address)); } catch {}
  }
  connectInbox();
  for (const data of saved?.convs || []) { const c = Conv.restore(data); S.convs.set(c.id,c); c.connect(); }
  S.active = S.convs.keys().next().value || null;
  if (S.active) document.body.classList.add('chatting');
  render();
}
async function logout() {
  await persist(); calls.close();
  for (const c of S.convs.values()) c.sock?.close(); S.inbox?.close();
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  S.convs.clear(); S.inbox = null; S.priv = null; S.me = null; S.vault = null; S.active = null; S.names = {}; S.ens.clear(); S.invites.clear(); S.lock?.(); S.lock = null;
  $('#invites').replaceChildren(); $('#messages').replaceChildren(); $('#privateBackup').textContent = ''; $('#app').hidden = true; $('#login').hidden = false;
  document.body.classList.remove('chatting'); renderVault();
}
class Socket {
  constructor(path,hello,handler,needsHuman = false) { Object.assign(this,{path,hello,handler,needsHuman}); this.closed = false; this.retry = 0; this.pending = new Map(); this.open().catch(report); }
  async open() {
    if (this.closed || !S.me) return;
    const token = this.needsHuman ? await human('room') : '';
    if (this.closed || !S.me) return;
    const ws = this.ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://')+location.host+this.path+(token ? '?token='+encodeURIComponent(token) : ''));
    ws.onmessage = e=>{
      let d; try { d = JSON.parse(e.data); } catch { return; }
      if (d.t === 'challenge') {
        const expected = this.path.includes('/room/') ? 'room:'+this.path.split('/')[4] : 'inbox:'+S.me.address;
        if (d.v !== 2 || d.host !== location.host || d.channel !== expected || !/^[0-9a-f]{64}$/.test(d.nonce)) return this.close();
        const hello = this.hello();
        ws.send(JSON.stringify({ t:'auth',address:S.me.address,hello,helloSig:signPersonal(helloMessage(location.host,expected,hello),S.priv),sig:signPersonal(loginMessage(location.host,expected,d.nonce,hello),S.priv) })); return;
      }
      if (d.t === 'ready') this.retry = 0;
      if (d.t === 'service') { const p = this.pending.get(d.id); if (p) { clearTimeout(p.timer); this.pending.delete(d.id); d.error ? p.reject(new Error(d.error)) : p.resolve(d.result); } return; }
      if (d.fatal) this.closed = true;
      this.handler(d);
    };
    ws.onclose = ()=>{
      this.handler({ t:'disconnected' });
      for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new Error(t('Disconnected'))); } this.pending.clear();
      if (!this.closed) this.timer = setTimeout(()=>this.open().catch(report),Math.min(30000,1000*2**this.retry++));
    };
  }
  send(d) { if (this.ws?.readyState !== 1) throw new Error(t('Disconnected')); this.ws.send(JSON.stringify(d)); }
  request(op,body = {}) { const id = randomId(); return new Promise((resolve,reject)=>{ const timer = setTimeout(()=>{ this.pending.delete(id); reject(new Error(t('Request timed out'))); },15000); this.pending.set(id,{resolve,reject,timer}); try { this.send({ t:'service',id,op,...body }); } catch(e) { clearTimeout(timer); this.pending.delete(id); reject(e); } }); }
  close() { this.closed = true; clearTimeout(this.timer); this.ws?.close(); }
}
const context = (room,p)=>canonical({ host:location.host, room, id:p.id, from:p.from,to:p.to,sid:p.sid,ts:p.ts,kind:p.kind });
class Conv {
  constructor(options) {
    Object.assign(this,options); this.id = this.kind+':'+this.roomId;
    this.local = { ...keypair(),session:randomId() }; this.members = new Map(); this.receivers = new Map(); this.generations = new Map(); this.seen = new Set(); this.banned = new Set();
    this.pendingPayloads = new Map(); this.retryPayloads = []; this.revision = 0;
    this.msgs = []; this.unread = 0; this.online = false; this.generation = 0; this.ratchet = null; this.sender = null; this.tail = Promise.resolve(); this.typing = new Map();
  }
  hello() { return { epk:this.local.pub,session:this.local.session,kind:this.kind,offline:!!this.offline,maxMembers:this.maxMembers || 32,peers:this.kind === 'dm' ? [S.me.address,this.peer].sort() : [] }; }
  connect() { this.sock = new Socket('/api/v2/room/'+this.roomId+'/ws',()=>this.hello(),d=>this.queue(()=>this.onData(d)).catch(report),true); }
  queue(fn) { const p = this.tail.then(fn); this.tail = p.catch(()=>{}); return p; }
  export() { return { kind:this.kind,title:this.title,roomId:this.roomId,peer:this.peer || null,offline:this.offline,maxMembers:this.maxMembers,root:this.root && hex(this.root),local:this.local,members:[...this.members],receivers:[...this.receivers].map(([k,v])=>[k,v.export()]),generations:[...this.generations],sender:this.sender?.export(),generation:this.generation,ratchet:this.ratchet?.export(),peerSession:this.peerSession,seen:[...this.seen].slice(-1500),banned:[...this.banned],owner:this.owner }; }
  static restore(o) { const c = new Conv(o); c.root = o.root ? unhex(o.root) : null; c.local = o.local; c.members = new Map(o.members); c.receivers = new Map(o.receivers.map(([k,v])=>[k,SenderChain.restore(v)])); c.generations = new Map(o.generations); c.seen = new Set(o.seen); c.banned = new Set(o.banned); c.sender = o.sender ? SenderChain.restore(o.sender) : null; c.ratchet = o.ratchet ? DoubleRatchet.restore(o.ratchet) : null; return c; }
  member(m) {
    if (!isAddress(m.address) || addressFromPub(m.pubkey) !== m.address || this.banned.has(m.address)) return false;
    if (this.kind === 'dm' && ![S.me.address,this.peer].includes(m.address)) return false;
    const h = m.hello;
    if (h.kind !== this.kind || h.offline !== this.offline || recoverPersonal(helloMessage(location.host,'room:'+this.roomId,h),m.helloSig).address !== m.address) return false;
    if (this.kind === 'dm' && canonical(h.peers) !== canonical([S.me.address,this.peer].sort())) return false;
    const changed = this.members.get(m.address)?.hello.session !== h.session;
    this.members.set(m.address,{ ...m, online:m.online !== false }); return changed;
  }
  async onData(d) {
    if (d.t === 'ready') {
      if (!d.config || d.config.offline !== this.offline || this.owner && this.owner !== d.config.owner) throw new Error(t('Room policy changed'));
      this.revision = d.config.revision; this.owner = d.config.owner; d.config.banned.forEach(x=>this.banned.add(x)); this.online = true;
      const previous = canonical([...this.members].map(([a,m])=>[a,m.hello.session]).sort());
      this.members.clear(); for (const m of d.members) this.member(m);
      const changed = previous !== canonical([...this.members].map(([a,m])=>[a,m.hello.session]).sort());
      if (this.kind === 'dm') await this.ensureDM(); else if (changed || !this.sender) await this.rotate();
      await persist();
    } else if (d.t === 'join') { this.revision = d.revision; const changed = this.member(d.member); if (changed) { if (this.kind === 'dm') await this.ensureDM(); else await this.rotate(); } }
    else if (d.t === 'leave') { this.revision = d.revision; if (d.address === S.me.address) { this.online = false; this.sock.close(); } if (this.members.delete(d.address)) { if (this.kind === 'room') await this.rotate(); } }
    else if (d.t === 'presence') { const m = this.members.get(d.address); if (m) m.online = d.online; }
    else if (d.t === 'packet') await this.receive(d,false);
    else if (d.t === 'history' && this.offline && d.expires > Date.now()) await this.receive(d.packet,true);
    else if (d.t === 'disconnected') this.online = false;
    else if (d.t === 'error') { const payload = this.pendingPayloads.get(d.id); this.pendingPayloads.delete(d.id); if (d.error === 'Membership changed' && payload) { this.msgs = this.msgs.filter(m=>m.id !== d.id); if (this.revision === d.revision) await this.sendInternal(payload); else this.retryPayloads.push(payload); } else { toast(t(d.error)); if (d.fatal) this.online = false; const m = this.msgs.find(m=>m.id === d.id); if (m) { m.pending = false; m.failed = true; } } }
    else if (d.t === 'sent') { this.pendingPayloads.delete(d.id); const m = this.msgs.find(x=>x.id === d.id); if (m) m.pending = false; }
    if (['ready','join','leave'].includes(d.t) && this.online) for (const payload of this.retryPayloads.splice(0)) await this.sendInternal(payload);
    render();
  }
  async ensureDM() {
    const peer = this.members.get(this.peer); if (!peer) return;
    this.peerPub = peer.pubkey;
    if (this.peerSession === peer.hello.session && this.ratchet) return;
    if (!this.local.priv) { this.local = { ...keypair(), session:randomId() }; this.ratchet = null; this.online = false; this.sock.close(); await persist(); this.connect(); return; }
    this.peerSession = peer.hello.session; this.helloReplied = false;
    const initiator = S.me.address.toLowerCase() < this.peer.toLowerCase();
    this.ratchet = new DoubleRatchet(pairKey(this.local,peer.hello,this.roomId),this.local,peer.hello.epk,initiator);
    await persist();
    if (initiator) await this.sendInternal({ type:'hello' });
  }
  packet(kind,to = null) { return { v:2,t:'packet',id:randomId(),from:S.me.address,to,ts:Date.now(),sid:this.local.session,kind }; }
  async transmit(p,body) {
    Object.assign(p,body); p.sig = signPersonal(packetMessage(location.host,this.roomId,p),S.priv);
    this.seen.add(p.id); this.trimSeen(); await persist(); this.sock.send(p); return p;
  }
  trimSeen() { while (this.seen.size > 1500) this.seen.delete(this.seen.values().next().value); }
  async rotate() {
    if (!this.online || this.banned.has(S.me.address)) return;
    const chain = random(32), epoch = randomId(); this.generation++;
    this.sender = new SenderChain(chain,epoch);
    for (const m of this.members.values()) {
      if (m.address === S.me.address || this.banned.has(m.address)) continue;
      const p = this.packet('key',m.address), header = { epoch,generation:this.generation,recipientSession:m.hello.session };
      const key = pairKey(this.local,m.hello,this.roomId,this.root);
      const body = await encrypt(key,JSON.stringify({ key:hex(chain),epoch }),context(this.roomId,p)+canonical(header)); key.fill(0);
      await this.transmit(p,{ header,...body });
    }
    await persist();
  }
  async receive(p,history) {
    if (!validPacket(p) || p.to && p.to !== S.me.address || this.banned.has(p.from)) return;
    if (!fresh(p.ts) && !(history && this.offline && p.ts <= Date.now()+LIMITS.maxSkewMs && Date.now()-p.ts <= LIMITS.ttl)) return;
    if (recoverPersonal(packetMessage(location.host,this.roomId,p),p.sig).address !== p.from) return;
    if (this.kind === 'dm' && p.from !== this.peer && p.from !== S.me.address) return;
    if (this.seen.has(p.id)) { this.sock.send({ t:'ack',id:p.id }); return; }
    const ctx = context(this.roomId,p); let payload;
    if (p.kind === 'control') {
      if (p.header.action === 'kick' && p.from === this.owner && isAddress(p.header.target)) {
        this.banned.add(p.header.target); this.members.delete(p.header.target); if (p.header.target === S.me.address) { this.online = false; this.sock.close(); } else if (this.kind === 'room') await this.rotate();
      }
      return;
    }
    if (p.kind === 'key' && this.kind === 'room') {
      const member = this.members.get(p.from);
      if (!member || p.sid !== member.hello.session || p.header.recipientSession !== this.local.session) return;
      const gen = p.header.generation, label = p.from+':'+p.sid;
      if (!Number.isSafeInteger(gen) || gen <= (this.generations.get(label) || 0)) return;
      const key = pairKey(this.local,member.hello,this.roomId,this.root);
      payload = JSON.parse(await decrypt(key,p.iv,p.ct,ctx+canonical(p.header))); key.fill(0);
      if (!/^[0-9a-f]{64}$/.test(payload.key) || payload.epoch !== p.header.epoch) return;
      this.receivers.set(label+':'+payload.epoch,new SenderChain(unhex(payload.key),payload.epoch)); this.generations.set(label,gen);
      while (this.receivers.size > 128) this.receivers.delete(this.receivers.keys().next().value);
    } else if (p.kind === 'group' && this.kind === 'room') {
      const chain = this.receivers.get(p.from+':'+p.sid+':'+p.header.epoch);
      if (!chain) { toast(t('Missing session key; ask the sender to reconnect')); return; }
      payload = JSON.parse(await chain.receive(p,ctx));
    } else if (p.kind === 'dm' && this.kind === 'dm' && p.sid === this.peerSession && this.ratchet) payload = JSON.parse(await this.ratchet.receive(p,ctx));
    else return;
    this.seen.add(p.id); this.trimSeen(); await persist(); this.sock.send({ t:'ack',id:p.id });
    if (p.kind === 'key') return;
    if (payload.type === 'hello') { this.local.priv = null; await persist(); if (this.ratchet?.cks && !this.helloReplied) { this.helloReplied = true; await this.sendInternal({ type:'hello-ack' }); } return; }
    if (payload.type === 'hello-ack') { this.local.priv = null; await persist(); return; }
    await this.displayPayload(p,payload,history);
  }
  async displayPayload(p,payload,history = false) {
    if (payload.type === 'typing') { if (!history) { this.typing.set(p.from,Date.now()+4000); setTimeout(render,4100); } return; }
    if (payload.type === 'reaction') { if (typeof payload.emoji !== 'string' || payload.emoji.length > 16) return; const msg = this.msgs.find(m=>m.id === payload.target); if (msg) { msg.reactions ||= {}; msg.reactions[p.from] = payload.emoji; } return; }
    if (payload.type === 'call') { if (!history) calls.receive(this,payload).catch(report); return; }
    if (!['text','file'].includes(payload.type)) return;
    if (payload.type === 'text' && (typeof payload.text !== 'string' || enc.encode(payload.text).length > LIMITS.maxPlain)) return;
    this.msgs.push({ ...payload,from:p.from,id:p.id,ts:p.ts,pending:p.from === S.me.address });
    if (this.msgs.length > 500) this.msgs.shift();
    if (S.active !== this.id && p.from !== S.me.address) this.unread++;
    if (p.from !== S.me.address && payload.text?.toLowerCase().includes('@'+S.me.address.toLowerCase())) toast(t('You were mentioned')+' · '+this.title);
    if (document.hidden && p.from !== S.me.address) document.title = '● KeyChat';
  }
  async sendInternal(payload) {
    if (!this.online) throw new Error(t('Disconnected'));
    const text = JSON.stringify(payload); if (enc.encode(text).length > LIMITS.maxPlain+2048) throw new Error(t('Message too long'));
    const p = this.packet(this.kind === 'dm' ? 'dm' : 'group',this.kind === 'dm' ? this.peer : null);
    const chain = this.kind === 'dm' ? this.ratchet : this.sender;
    if (!chain || this.kind === 'dm' && !chain.cks) throw new Error(t('Waiting for the other person'));
    const encrypted = await chain.send(text,context(this.roomId,p),{ revision:this.revision }); this.pendingPayloads.set(p.id,payload); await this.transmit(p,encrypted);
    if (['text','file','reaction'].includes(payload.type)) await this.displayPayload(p,payload); render(); return true;
  }
  sendPayload(payload) { return this.queue(()=>this.sendInternal(payload)); }
  async control(action,target = null) {
    return this.queue(async()=>{ const p = this.packet('control'); const header = { action,target }; const body = await encrypt(random(32),'{}',context(this.roomId,p)+canonical(header)); await this.transmit(p,{ header,...body }); });
  }
}
async function openRoom() {
  if ($('#roomOffline').checked && !S.vault) throw new Error(t('Save your identity in a vault before enabling offline delivery'));
  const name = $('#roomName').value.trim(); const { roomId,root } = await roomSecrets(name,$('#roomPass').value);
  const id = 'room:'+roomId;
  if (!S.convs.has(id)) { const c = new Conv({ kind:'room',roomId,root,title:name,offline:$('#roomOffline').checked,maxMembers:Number($('#roomLimit').value) }); S.convs.set(id,c); await persist(); c.connect(); }
  $('#roomPass').value = ''; activate(id); $('#roomDialog').close();
}
async function openDM(peer,offline = false,sendInvite = true) {
  if (!isAddress(peer)) peer = await resolveENS(peer);
  peer = toChecksum(peer); if (peer === S.me.address) throw new Error(t('Choose another identity'));
  if (offline && !S.vault) throw new Error(t('Save your identity in a vault before enabling offline delivery'));
  const roomId = dmRoomIdOf(S.me.address,peer),id = 'dm:'+roomId;
  if (!S.convs.has(id)) { const c = new Conv({ kind:'dm',roomId,peer,title:peer,offline,maxMembers:2 }); S.convs.set(id,c); await persist(); c.connect(); if (sendInvite) await invite(c); }
  activate(id); $('#dmDialog').close();
}
async function invite(c) {
  const body = { id:randomId(),from:S.me.address,to:c.peer,ts:Date.now(),offline:c.offline };
  const sig = signPersonal(inviteMessage(location.host,body),S.priv), token = await human('invite');
  const r = await fetch('/api/v2/inbox/'+c.peer+'/ping',{ method:'POST',headers:{ 'Content-Type':'application/json','X-Turnstile-Token':token },body:JSON.stringify({ ...body,sig }) });
  const result = await r.json(); if (!r.ok) throw new Error(result.error);
  toast(result.delivered ? t('Invitation delivered') : result.pushed ? t('Private notification sent') : t('Recipient offline; notifications are not enabled'));
}
function connectInbox() {
  const local = keypair(), session = randomId();
  S.inbox = new Socket('/api/v2/inbox/'+S.me.address+'/ws',()=>({ epk:local.pub,session,kind:'inbox',offline:false }),d=>{
    if (d.t !== 'invite' || S.invites.has(d.id)) return;
    const { t:ignore, sig, history,...body } = d;
    if (!fresh(body.ts) && !(history && Date.now()-body.ts < LIMITS.ttl && body.ts <= Date.now())) return;
    try { if (body.to !== S.me.address || recoverPersonal(inviteMessage(location.host,body),sig).address !== body.from) return; } catch { return; }
    S.invites.add(d.id);
    const box = el('div','invite'); box.append(avatar(body.from),el('span','',nameOf(body.from)+' · '+t('Private invitation')+(body.offline ? ' · 24h' : '')));
    const yes = el('button','primary',t('Accept')), no = el('button','quiet',t('Dismiss'));
    yes.onclick = run(async()=>{ await openDM(body.from,!!body.offline,false); box.remove(); }); no.onclick = ()=>box.remove(); box.append(yes,no); $('#invites').append(box);
  });
}
function activate(id) { S.active = id; const c = S.convs.get(id); if (c) c.unread = 0; document.body.classList.add('chatting'); render(); $('#text').focus(); }
let queued = false;
function render() { if (queued) return; queued = true; requestAnimationFrame(()=>{ queued = false; draw(); }); }
function draw() {
  if (!S.me) return;
  const list = $('#convs'); list.replaceChildren(); const search = $('#search').value.toLowerCase();
  for (const c of S.convs.values()) {
    const title = c.kind === 'dm' ? nameOf(c.peer) : c.title;
    if (!title.toLowerCase().includes(search)) continue;
    const button = el('button','conversation'+(c.id === S.active ? ' selected' : '')); button.append(avatar(c.peer || c.roomId));
    const info = el('span','conversation-info'); info.append(el('strong','',title),el('small','',c.msgs.at(-1)?.text?.slice(0,45) || (c.offline ? t('Offline delivery · 24h') : t('Live only')))); button.append(info);
    if (c.unread) button.append(el('span','badge',String(c.unread))); button.onclick = ()=>activate(c.id); list.append(button);
  }
  const c = S.convs.get(S.active); $('#empty').hidden = !!c; $('#chat').hidden = !c; if (!c) return;
  $('#chatTitle').textContent = c.kind === 'dm' ? nameOf(c.peer) : c.title;
  const ready = c.kind === 'dm' ? !!c.ratchet?.cks : !!c.sender;
  $('#chatStatus').textContent = !c.online ? t('Connecting…') : !ready ? t('Waiting for the other person') : t('End-to-end encrypted')+' · '+(c.offline ? '24h' : t('Live only'));
  $('#send').disabled = !(ready && c.online); $('#attach').disabled = !(ready && c.online && S.config.files);
  for (const id of ['audioCall','videoCall','safety','nickname','inviteAgain']) $('#'+id).hidden = c.kind !== 'dm';
  $('#audioCall').disabled = $('#videoCall').disabled = !(ready && c.online);
  const box = $('#messages'), bottom = box.scrollHeight-box.scrollTop-box.clientHeight < 80; box.replaceChildren();
  if (!c.msgs.length) { const note = el('div','conversation-start'); note.append(el('span','shield','◇'),el('h3','',t('Your conversation stays yours')),el('p','',c.offline ? t('Encrypted delivery for 24 hours. Keys stay on your device.') : t('Messages are relayed live. Nothing is queued on the server.'))); box.append(note); }
  for (const m of c.msgs) {
    const mine = m.from === S.me.address, row = el('article','message'+(mine ? ' mine' : ''));
    if (!mine) row.append(avatar(m.from)); const body = el('div','message-body');
    if (!mine && c.kind === 'room') body.append(el('small','sender',nameOf(m.from)));
    const bubble = el('div','bubble');
    if (m.type === 'file') { const b = el('button','file-card','↧ '+m.name+' · '+Math.ceil(m.size/1024)+' KB'); b.onclick = run(()=>downloadFile(m)); bubble.append(b,el('small','',t('Encrypted attachment · expires in 24h'))); }
    else {
      bubble.innerHTML = DOMPurify.sanitize(marked.parse(m.text || '',{ breaks:true, async:false }),{ ALLOWED_TAGS:['p','br','strong','em','del','code','pre','blockquote','ul','ol','li','a'], ALLOWED_ATTR:['href','title'] });
      for (const a of bubble.querySelectorAll('a')) { if (!/^https?:\/\//i.test(a.getAttribute('href') || '')) a.removeAttribute('href'); a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    }
    const meta = el('div','message-meta',new Date(m.ts).toLocaleTimeString([],{ hour:'2-digit',minute:'2-digit' })+' · '+(m.failed ? t('Not delivered') : mine && m.pending ? t('Sending…') : t('Verified')));
    const react = el('button','react-button','♡'); react.title = t('React'); react.onclick = run(()=>c.sendPayload({ type:'reaction',target:m.id,emoji:'❤️' })); meta.append(react);
    if (m.reactions) meta.append(el('span','reactions',Object.values(m.reactions).join(' ')));
    body.append(bubble,meta); row.append(body); box.append(row);
  }
  if (bottom) box.scrollTop = box.scrollHeight;
  $('#typing').textContent = [...c.typing].filter(([,until])=>until > Date.now()).map(([a])=>nameOf(a)).join(', ')+( [...c.typing.values()].some(x=>x > Date.now()) ? ' '+t('is typing…') : '');
  $('#membersList').replaceChildren();
  for (const [a,m] of c.members) {
    const row = el('div','member-row'); row.append(avatar(a)); const info = el('button','member-name',a === S.me.address ? t('You') : nameOf(a)); info.title = a;
    info.onclick = run(()=>{ if (a !== S.me.address) return openDM(a); }); row.append(info,el('span','presence'+(m.online ? ' online' : '')));
    if (c.owner === S.me.address && c.kind === 'room' && a !== S.me.address) { const kick = el('button','quiet',t('Remove')); kick.onclick = run(()=>c.control('kick',a)); row.append(kick); }
    $('#membersList').append(row);
  }
}
function renderVault() { const v = vaultInfo(); $('#unlock').hidden = !v; $('#forget').hidden = !v; $('#unlock').textContent = v?.mode === 'passkey' ? t('Unlock with Passkey') : t('Unlock saved identity'); $('#migrate').hidden = !legacyKey(); }
const calls = new Calls({ show:(local,remote)=>{ $('#callPanel').hidden = false; $('#localVideo').srcObject = local; if (remote) { $('#remoteVideo').srcObject = remote; $('#remoteVideo').play().catch(()=>{}); } }, end:()=>{ $('#callPanel').hidden = true; $('#localVideo').srcObject = null; $('#remoteVideo').srcObject = null; }, ask:(conv,msg,accept)=>{
  const box = el('div','invite'); box.append(el('span','',nameOf(conv.peer)+' · '+t(msg.video ? 'Incoming video call' : 'Incoming voice call')));
  const yes = el('button','primary',t('Accept')),no = el('button','quiet',t('Decline')); yes.onclick = ()=>{ box.remove(); accept(true); }; no.onclick = ()=>{ box.remove(); accept(false); }; box.append(yes,no); $('#invites').append(box); setTimeout(()=>box.remove(),60000);
} });
function bind() {
  $('#genBtn').onclick = ()=>{ $('#privInput').value = newPrivateKey(); $('#loginHint').textContent = t('Back up this private key before continuing.'); };
  $('#showKey').onclick = ()=>$('#privInput').type = $('#privInput').type === 'password' ? 'text' : 'password';
  $('#loginForm').onsubmit = run(async()=>{
    const priv = normalizePriv($('#privInput').value),mode = $('#saveMode').value;
    const key = mode === 'memory' ? null : await createVault(priv,mode,$('#localPassword').value);
    removeLegacy(); await login(priv,key);
  });
  $('#unlock').onclick = run(async()=>{ const {priv,key} = await unlockVault($('#localPassword').value); await login(priv,key); });
  $('#forget').onclick = ()=>{ $('#forgetDialog').showModal(); };
  $('#confirmForget').onclick = ()=>{ forgetVault(); $('#forgetDialog').close(); renderVault(); };
  $('#migrate').onclick = ()=>{ $('#privInput').value = legacyKey() || ''; $('#saveMode').value = 'password'; toast(t('Set a local password and sign in to replace the old plaintext key')); };
  $('#wallet').onclick = run(async()=>{ const { priv } = await walletLogin(); $('#privInput').value = priv; $('#loginHint').textContent = t('Wallet chat key ready. Choose local protection and sign in.'); });
  $('#logout').onclick = run(logout); $('#copyAddr').onclick = run(async()=>{ await navigator.clipboard.writeText(S.me.address); toast(t('Address copied')); });
  $('#backupKey').onclick = ()=>{ $('#backupDialog').showModal(); $('#privateBackup').textContent = S.priv; };
  $('#backupDialog').addEventListener('close',()=>$('#privateBackup').textContent = '');
  $('#newRoom').onclick = ()=>$('#roomDialog').showModal(); $('#newDM').onclick = ()=>$('#dmDialog').showModal();
  $('#roomForm').onsubmit = run(openRoom);
  $('#dmForm').onsubmit = run(()=>openDM($('#dmAddr').value.trim(),$('#dmOffline').checked));
  $('#sendForm').onsubmit = run(async()=>{ const text = $('#text').value.trim(),c = S.convs.get(S.active); if (!c || !text) return; if (enc.encode(text).length > LIMITS.maxPlain) throw new Error(t('Message too long')); await c.sendPayload({ type:'text',text }); $('#text').value = ''; $('#text').focus(); });
  let lastTyped = 0;
  $('#text').oninput = ()=>{ const c = S.convs.get(S.active); if (c && Date.now()-lastTyped > 3000) { lastTyped = Date.now(); c.sendPayload({ type:'typing' }).catch(()=>{}); } };
  $('#text').onkeydown = e=>{ if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#sendForm').requestSubmit(); } };
  $('#emoji').onclick = ()=>{ $('#text').value += ' 😊'; $('#text').focus(); };
  $('#mention').onclick = ()=>{ $('#membersDialog').showModal(); const c = S.convs.get(S.active); const a = [...c.members.keys()].find(x=>x !== S.me.address); if (a) { $('#text').value += '@'+a+' '; $('#membersDialog').close(); $('#text').focus(); } };
  $('#attach').onclick = ()=>$('#fileInput').click(); $('#fileInput').onchange = run(async()=>{ const c = S.convs.get(S.active),file = $('#fileInput').files[0]; if (!c || !file) return; toast(t('Encrypting attachment…')); await c.sendPayload(await uploadFile(c,file)); $('#fileInput').value = ''; });
  $('#members').onclick = ()=>$('#membersDialog').showModal();
  $('#leave').onclick = run(async()=>{ const c = S.convs.get(S.active); if (!c) return; if (c.online) await c.control('leave'); c.sock.close(); S.convs.delete(c.id); S.active = S.convs.keys().next().value || null; await persist(); render(); });
  $('#safety').onclick = ()=>{ const c = S.convs.get(S.active); if (!c?.peerPub) return toast(t('Waiting for the other person')); $('#safetyCode').textContent = safetyCode(S.me.pubkey,c.peerPub); $('#safetyPeer').textContent = c.peer; $('#safetyDialog').showModal(); };
  $('#nickname').onclick = ()=>{ const c = S.convs.get(S.active); $('#aliasInput').value = S.names[c.peer] || ''; $('#aliasDialog').showModal(); };
  $('#aliasForm').onsubmit = run(async()=>{ const c = S.convs.get(S.active); S.names[c.peer] = $('#aliasInput').value.trim().slice(0,64); await persist(); $('#aliasDialog').close(); render(); });
  $('#resolveName').onclick = run(async()=>{ const c = S.convs.get(S.active); const name = await lookupENS(c.peer); if (!name) throw new Error(t('No verified ENS name on Ethereum mainnet')); S.ens.set(c.peer,name); render(); });
  $('#inviteAgain').onclick = run(()=>invite(S.convs.get(S.active)));
  $('#audioCall').onclick = run(()=>calls.start(S.convs.get(S.active),false)); $('#videoCall').onclick = run(()=>calls.start(S.convs.get(S.active),true)); $('#hangup').onclick = run(()=>calls.hangup());
  $('#notifications').onclick = run(async()=>{
    if (!S.config.pushKey || !('PushManager' in window)) throw new Error(t('Push notifications are unavailable'));
    if (await Notification.requestPermission() !== 'granted') throw new Error(t('Notification permission not granted'));
    const reg = await navigator.serviceWorker.ready;
    const raw = S.config.pushKey.replaceAll('-','+').replaceAll('_','/');
    const key = Uint8Array.from(atob(raw+'='.repeat((4-raw.length%4)%4)),c=>c.charCodeAt(0));
    const subscription = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly:true,applicationServerKey:key });
    await S.inbox.request('push',{ endpoint:subscription.endpoint }); toast(t('Private invitation notifications enabled'));
  });
  $('#disableNotifications').onclick = run(async()=>{ await S.inbox.request('unpush'); const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); await sub?.unsubscribe(); toast(t('Notifications disabled')); });
  $('#settings').onclick = ()=>$('#settingsDialog').showModal(); $('#search').oninput = render;
  $('#theme').onchange = ()=>{ document.documentElement.dataset.theme = $('#theme').value; localStorage.setItem('keychat.theme',$('#theme').value); };
  $('#language').onchange = ()=>{ setLanguage($('#language').value); localize(); renderVault(); render(); };
  $('#back').onclick = ()=>document.body.classList.remove('chatting');
  for (const button of document.querySelectorAll('[data-close]')) button.onclick = ()=>button.closest('dialog').close();
  document.addEventListener('visibilitychange',()=>{ if (!document.hidden) document.title = 'KeyChat'; });
}
async function init() {
  const r = await fetch('/api/v2/config'); S.config = await r.json();
  if (!r.ok || S.config.version !== 2) throw new Error('KeyChat v2 backend unavailable');
  const theme = localStorage.getItem('keychat.theme') || 'wechat'; document.documentElement.dataset.theme = theme; $('#theme').value = theme;
  setLanguage(localStorage.getItem('keychat.language') || navigator.language); localize(); bind(); renderVault();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(report);
  $('#login').hidden = false;
}
init().catch(report);
