import {canPreviewVideo,previewVideo} from './video-preview.js';
import {MAX_ADMISSION_CHANGES,initialAdmission,admitted,managesGroup,admissionDigest,admissionMessage,verifyAdmissionHistory} from '../shared/group-admission.js';
import {initialRoles,roleDigest,roleMessage,verifyRoleHistory,canRemoveMember} from '../shared/group-roles.js';
import { uploadParts } from './file-parts.js';
import { acceptMessageChange,applyMessageChange,changeKey } from './message-changes.js';
import { messagePage } from './message-page.js';
import QRCode from 'qrcode';
import { normalizeContacts,contactAddress,contactLink } from './contacts.js';
import { historyArchive,sealHistory,openHistory,newRecoveryCode,validateArchive } from './history-backup.js';
import { cleanImage } from './image-clean.js';
import { VoiceRecorder,audioType } from './voice-recorder.js';
import { callQuality } from './call-quality.js';
import {IdleLock,LOCK_MINUTES} from './idle-lock.js';
import {defaultInvitePolicy,normalizeInvitePolicy,permitsInvite} from '../shared/invite-policy.js';
import { ChatAgentSDK } from './ai-sdk.js';
import { AgentConnection } from './ai-connection.js';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { signPersonal, recoverPersonal, addressFromPub, isAddress, toChecksum, hex, unhex } from '../shared/eth.js';
import { loginMessage, helloMessage, packetMessage, inviteMessage, canonical, fresh, validPacket, LIMITS, sidOK, profileMessage } from '../shared/protocol.js';
import { roomSecrets, dmRoomIdOf, encrypt, decrypt, newPrivateKey, normalizePriv, accountOf, randomId, random, keypair, pairKey, safetyCode, kdf, enc } from './crypto.js';
import { DoubleRatchet, SenderChain } from './ratchet.js';
import { createVault, unlockVault, vaultInfo, saveState, loadState, legacyKey, removeLegacy, forgetVault } from './vault.js';
import { walletLogin, lookupENS, resolveENS } from './wallet.js';
import { uploadFile, downloadFile,previewFile,canPreview,checkCancelled,readAttachment } from './files.js';
import { Calls } from './calls.js';
import { t, setLanguage, localize } from './i18n.js';
const $ = s=>document.querySelector(s);
const el = (tag,cls,text)=>{ const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const short = a=>a.slice(0,6)+'…'+a.slice(-4);
const S = { priv:null, me:null, vault:null, convs:new Map(), active:null, names:{}, ens:new Map(), inbox:null, config:null, save:Promise.resolve(), invites:new Set(), lock:null, storageFault:false, profile:null, reply:null, privacy:defaultInvitePolicy(), privacyReady:Promise.resolve(false),autoLockMinutes:0,locking:false,showArchived:false,importedArchives:[],contacts:[],pendingUpload:null };
const nameOf = a=>S.names[a] || S.contacts.find(c=>c.address===a)?.name || S.ens.get(a) || short(a);
function toast(text) { $('#notice').textContent = text; $('#notice').hidden = false; clearTimeout(toast.timer); toast.timer = setTimeout(()=>$('#notice').hidden = true,6000); }
const report = e=>toast(t(e?.message || String(e)));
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
  const state = JSON.parse(JSON.stringify({ schema:2,address:S.me.address,names:S.names,privacy:S.privacy,autoLockMinutes:S.autoLockMinutes,importedArchives:S.importedArchives,contacts:S.contacts,pendingUpload:S.pendingUpload,convs:[...S.convs.values()].map(c=>c.export()) }));
  const key = S.vault;
  const namesKey = kdf(unhex(S.priv),enc.encode(S.me.address),'local-aliases');
  S.save = S.save.catch(()=>{}).then(async()=>{
    if (key) await saveState(key,state);
    localStorage.setItem('keychat.v2.aliases.'+state.address,JSON.stringify(await encrypt(namesKey,JSON.stringify(state.names),'aliases/'+state.address)));
  }).catch(error=>{S.storageFault=true;for(const c of S.convs.values())c.sock?.close();throw new Error(t('Local storage failed; messaging paused. Unlock again after fixing storage.'));}); return S.save;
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
  let saved,importedArchives,contacts;
  try { saved = key ? await loadState(key) : null; if (saved && saved.address !== me.address) throw new Error('Vault identity mismatch');contacts=normalizeContacts(saved?.contacts||[]);importedArchives=(saved?.importedArchives||[]).slice(-3).map(item=>({id:item.id,archive:validateArchive(item.archive)})); }
  catch (error) { S.lock?.(); S.lock = null; throw error; }
  S.priv = priv; S.me = me; S.vault = key; S.storageFault=false;S.locking=false;S.autoLockMinutes=key&&LOCK_MINUTES.includes(saved?.autoLockMinutes)?saved.autoLockMinutes:0;
  $('#privInput').value = ''; $('#localPassword').value = ''; $('#app').hidden = true;
  $('#meAddr').textContent = me.address; $('#meAvatar').replaceChildren(avatar(me.address));
  S.importedArchives=importedArchives;S.contacts=contacts;S.pendingUpload=saved?.pendingUpload?.expires>Date.now()?saved.pendingUpload:null;
  S.names = saved?.names || {};S.privacy=saved?.privacy?normalizeInvitePolicy(saved.privacy):defaultInvitePolicy();
  if (!saved) {
    const aliases = localStorage.getItem('keychat.v2.aliases.'+me.address);
    if (aliases) try { const d = JSON.parse(aliases); S.names = JSON.parse(await decrypt(kdf(unhex(priv),enc.encode(me.address),'local-aliases'),d.iv,d.ct,'aliases/'+me.address)); } catch {}
  }
  for (const data of saved?.convs || []) { const c = Conv.restore(data); S.convs.set(c.id,c); c.connect(); }
  // Do not advertise a live session before the invitation inbox is authenticated.
  connectInbox();let readinessTimer;
  const ready=await Promise.race([S.privacyReady,new Promise(resolve=>{readinessTimer=setTimeout(()=>resolve(false),15000);})]).finally(()=>clearTimeout(readinessTimer));
  if(S.me?.address!==me.address)return;
  if(!ready){await logout();throw new Error(t('Disconnected'));}
  if(S.pendingUpload){const c=S.convs.get(S.pendingUpload.conversationId),mid=S.pendingUpload.fileId?.slice(0,32);if(c?.logicalSeen.has(S.me.address+':'+mid)||c?.outbox.has(mid))S.pendingUpload=null;}
  S.showArchived=false;S.active = [...S.convs.values()].find(c=>!c.archived)?.id || null;
  if (S.active) document.body.classList.add('chatting');
  $('#login').hidden=true;$('#app').hidden=false;
  idleLock.configure(S.autoLockMinutes);$('#autoLockMinutes').value=String(S.autoLockMinutes);render();if(pendingContact){const address=pendingContact;pendingContact=null;if(address!==S.me.address){$('#dmAddr').value=address;$('#dmDialog').showModal();}}
}
async function logout() {
  if(S.locking||!S.me)return;S.locking=true;idleLock.stop();cancelTransfer();clearPreview();clearVoice();clearAudio();clearVideo();
  // Hide sensitive UI and revoke live capabilities before waiting for disk I/O.
  $('#app').hidden=true;for(const d of document.querySelectorAll('dialog[open]'))d.close();
  $('#contactList').replaceChildren();$('#contactName').value='';$('#contactAddress').value='';clearHistoryBackupUI();$('#privateBackup').textContent='';$('#text').value='';$('#messages').replaceChildren();
  aiConnection.disconnect();calls.close();
  for (const c of S.convs.values()) {clearInterval(c.flushTimer);c.sock?.close();} S.inbox?.close();
  try { await persist(); } catch(error) { report(error); }
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  S.convs.clear(); S.inbox = null; S.priv = null; S.me = null; S.vault = null; S.active = null; S.names = {};S.importedArchives=[];S.contacts=[];S.pendingUpload=null;S.privacy=defaultInvitePolicy(); S.ens.clear(); S.invites.clear(); S.lock?.(); S.lock = null;
  $('#invites').replaceChildren(); $('#messages').replaceChildren(); $('#privateBackup').textContent = ''; $('#app').hidden = true; $('#login').hidden = false;
  document.body.classList.remove('chatting');S.locking=false;S.autoLockMinutes=0;S.showArchived=false;document.title='KeyChat'; renderVault();
}
class Socket {
  constructor(path,hello,handler,needsHuman = false) { Object.assign(this,{path,hello,handler,needsHuman}); this.closed = false; this.retry = 0; this.pending = new Map(); this.open().catch(report); }
  async open() {
    if (this.closed || !S.me || S.locking) return;
    const token = this.needsHuman ? await human('room') : '';
    if (this.closed || !S.me || S.locking) return;
    const ws = this.ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://')+location.host+this.path+(token ? '?token='+encodeURIComponent(token) : ''));
    ws.onmessage = e=>{
      if(this.closed||!S.me||S.locking)return;
      let d; try { d = JSON.parse(e.data); } catch { return; }
      if (d.t === 'challenge') {
        const expected = this.path.includes('/room/') ? 'room:'+this.path.split('/')[4] : 'inbox:'+S.me.address;
        if (d.v !== 2 || d.host !== location.host || d.channel !== expected || !/^[0-9a-f]{64}$/.test(d.nonce)) return this.close();
        const hello = this.hello();
        ws.send(JSON.stringify({ t:'auth',address:S.me.address,hello,helloSig:signPersonal(helloMessage(location.host,expected,hello),S.priv),sig:signPersonal(loginMessage(location.host,expected,d.nonce,hello),S.priv) })); return;
      }
      if (d.t === 'ready') { this.retry = 0; this.authenticated=true; }
      if (d.t === 'service') { const p = this.pending.get(d.id); if (p) { clearTimeout(p.timer); this.pending.delete(d.id); d.error ? p.reject(new Error(d.error)) : p.resolve(d.result); } return; }
      if (d.fatal) this.closed = true;
      this.handler(d);
    };
    ws.onclose = ()=>{
      this.authenticated=false;this.handler({ t:'disconnected' });
      for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new Error(t('Disconnected'))); } this.pending.clear();
      if (!this.closed) this.timer = setTimeout(()=>this.open().catch(report),Math.min(30000,1000*2**this.retry++)*(.8+Math.random()*.4));
    };
  }
  send(d) { if (this.ws?.readyState !== 1) throw new Error(t('Disconnected')); this.ws.send(JSON.stringify(d)); }
  async request(op,body = {}) { const until=Date.now()+15000;while(!this.authenticated&&!this.closed&&Date.now()<until)await new Promise(r=>setTimeout(r,100));if(!this.authenticated)throw new Error(t('Disconnected')); const id = randomId(); return new Promise((resolve,reject)=>{ const timer = setTimeout(()=>{ this.pending.delete(id); reject(new Error(t('Request timed out'))); },15000); this.pending.set(id,{resolve,reject,timer}); try { this.send({ t:'service',id,op,...body }); } catch(e) { clearTimeout(timer); this.pending.delete(id); reject(e); } }); }
  close() { this.closed = true; clearTimeout(this.timer); this.ws?.close(); }
}
const context = (room,p)=>canonical({ host:location.host, room, id:p.id, from:p.from,to:p.to,sid:p.sid,ts:p.ts,kind:p.kind });
class Conv {
  constructor(options) {
    Object.assign(this,options); this.id = this.kind+':'+this.roomId;
    this.local = { ...keypair(),session:randomId() }; this.members = new Map(); this.receivers = new Map(); this.generations = new Map(); this.seen = new Set(); this.banned = new Set();
    this.pendingPayloads = new Map(); this.retryPayloads = []; this.revision = 0;this.outbox=new Map();this.logicalSeen=new Set();this.history=false;this.retention=7;this.draft='';this.pinned=false;this.archived=false;this.muted=false;this.shareTyping=true;this.shareReceipts=true;
    this.msgs = [];this.messageChanges=new Map(); this.unread = 0; this.online = false; this.generation = 0; this.ratchet = null; this.sender = null; this.tail = Promise.resolve(); this.typing = new Map();
  }
  hello() { return { epk:this.local.pub,session:this.local.session,kind:this.kind,offline:!!this.offline,maxMembers:this.maxMembers || 32,...(this.kind==='room'?{approval:!!this.approvalChoice}:{}),peers:this.kind === 'dm' ? [S.me.address,this.peer].sort() : [] }; }
  connect() { this.sock?.close();this.online=false;this.joinError=null;clearInterval(this.flushTimer);this.flushTimer=setInterval(()=>{if(this.online&&this.outbox.size)this.queue(()=>this.flushOutbox()).catch(report);},2000); const sock=new Socket('/api/v2/room/'+this.roomId+'/ws',()=>this.hello(),d=>{if(this.sock===sock)this.queue(()=>this.onData(d)).catch(error=>{if(['ready','group-roles','group-admission'].includes(d.t)){this.online=false;this.joinError='Group policy verification failed';sock.close();render();}report(error);});},true);this.sock=sock; }
  queue(fn) { const p = this.tail.then(()=>{if(S.locking||!S.me)throw new Error(t('Messaging paused'));return fn();}); this.tail = p.catch(()=>{}); return p; }
  export() { return {admission:this.admission,approvalChoice:this.approvalChoice,roles:this.roles,messageChanges:this.history?[...this.messageChanges].filter(([,v])=>v.ts>Date.now()-this.retention*86400000):[],archived:this.archived,pinned:this.pinned,muted:this.muted,shareTyping:this.shareTyping,shareReceipts:this.shareReceipts,history:this.history,retention:this.retention,draft:this.draft,messages:this.history?this.msgs.filter(m=>m.ts>Date.now()-this.retention*86400000).slice(-2000):[],outbox:[...this.outbox],logicalSeen:[...this.logicalSeen].slice(-3000),revision:this.revision,kind:this.kind,title:this.title,roomId:this.roomId,peer:this.peer || null,offline:this.offline,maxMembers:this.maxMembers,root:this.root && hex(this.root),local:this.local,members:[...this.members],receivers:[...this.receivers].map(([k,v])=>[k,v.export()]),generations:[...this.generations],sender:this.sender?.export(),generation:this.generation,ratchet:this.ratchet?.export(),peerSession:this.peerSession,seen:[...this.seen].slice(-1500),banned:[...this.banned],owner:this.owner }; }
  static restore(o) { const c = new Conv(o);c.messageChanges=new Map(o.messageChanges||[]); c.archived=!!o.archived;c.pinned=!!o.pinned;c.muted=!!o.muted;c.shareTyping=o.shareTyping!==false;c.shareReceipts=o.shareReceipts!==false;c.generation=o.generation||0;c.history=!!o.history;c.retention=o.retention||7;c.draft=o.draft||'';c.msgs=o.messages||[];c.outbox=new Map(o.outbox||[]);c.logicalSeen=new Set(o.logicalSeen||[]);for(const entry of c.outbox.values()){if(['text','file'].includes(entry.payload.type)&&!c.msgs.some(m=>m.id===entry.payload.mid))c.msgs.push({...entry.payload,id:entry.payload.mid,from:S.me.address,ts:entry.createdAt,status:entry.status});} c.root = o.root ? unhex(o.root) : null; c.local = o.local; c.members = new Map(o.members); c.receivers = new Map(o.receivers.map(([k,v])=>[k,SenderChain.restore(v)])); c.generations = new Map(o.generations); c.seen = new Set(o.seen); c.banned = new Set(o.banned); c.sender = o.sender ? SenderChain.restore(o.sender) : null; c.ratchet = o.ratchet ? DoubleRatchet.restore(o.ratchet) : null; return c; }
  member(m) {
    if (!isAddress(m.address) || addressFromPub(m.pubkey) !== m.address || this.banned.has(m.address)) return false;
    if(this.kind==='room'&&this.admission&&!admitted(this.admission,this.roles||initialRoles(this.owner),m.address))return false;
    if (this.kind === 'dm' && ![S.me.address,this.peer].includes(m.address)) return false;
    const h = m.hello;
    if (h.kind !== this.kind || h.offline !== this.offline || recoverPersonal(helloMessage(location.host,'room:'+this.roomId,h),m.helloSig).address !== m.address) return false;
    if (this.kind === 'dm' && canonical(h.peers) !== canonical([S.me.address,this.peer].sort())) return false;
    const changed = this.members.get(m.address)?.hello.session !== h.session;
    this.members.set(m.address,{ ...m, online:m.online !== false }); return changed;
  }
  async onData(d) {
    if (d.t === 'ready') {
      if (!d.config || d.config.offline !== this.offline || this.kind==='dm'&&this.owner&&this.owner!==d.config.owner) throw new Error(t('Room policy changed'));
      if(this.kind==='room'){
        const roles=verifyRoleHistory(d.config.roleHistory||{genesis:d.config.owner,changes:[]},location.host,this.roomId,this.roles||(this.owner?initialRoles(this.owner):null));
        if(roles.owner!==d.config.owner)throw new Error(t('Room policy changed'));
        this.roles=roles;this.roleHistory=d.config.roleHistory||{genesis:d.config.owner,changes:[]};
        this.admission=verifyAdmissionHistory(d.config.admissionHistory||{mode:'open',changes:[]},this.roleHistory,location.host,this.roomId,this.admission||null);
        if(!admitted(this.admission,roles,S.me.address))throw new Error(t('Waiting for group approval'));
      }
      this.revision = d.config.revision; this.owner = d.config.owner; d.config.banned.forEach(x=>this.banned.add(x)); this.online = true;this.joinError=null;
      const previous = canonical([...this.members].map(([a,m])=>[a,m.hello.session]).sort());
      this.members.clear(); for (const m of d.members) this.member(m);
      const changed = previous !== canonical([...this.members].map(([a,m])=>[a,m.hello.session]).sort());
      if (this.kind === 'dm') await this.ensureDM(); else if (changed || !this.sender) await this.rotate();
      await persist();
    } else if(d.t==='group-roles'&&this.kind==='room'){this.roles=verifyRoleHistory(d.roleHistory,location.host,this.roomId,this.roles||initialRoles(this.owner));this.owner=this.roles.owner;this.roleHistory=d.roleHistory;await this.refreshJoinRequests();await persist();}
    else if(d.t==='group-admission'&&this.kind==='room'){this.admission=verifyAdmissionHistory(d.admissionHistory,this.roleHistory,location.host,this.roomId,this.admission);let removed=false;for(const a of this.members.keys())if(!admitted(this.admission,this.roles,a)){this.members.delete(a);removed=true;}await persist();if(removed)await this.rotate();}
    else if(d.t==='group-requests'&&this.kind==='room')await this.refreshJoinRequests();
    else if (d.t === 'join') { this.revision = d.revision; const changed = this.member(d.member); if (changed) { if (this.kind === 'dm') await this.ensureDM(); else await this.rotate(); } }
    else if (d.t === 'leave') { this.revision = d.revision; if (d.address === S.me.address) { this.online = false; this.sock.close(); } if (this.members.delete(d.address)) { if (this.kind === 'room') await this.rotate(); } }
    else if (d.t === 'presence') { const m = this.members.get(d.address); if (m) m.online = d.online; }
    else if (d.t === 'packet') await this.receive(d,false);
    else if (d.t === 'history' && this.offline && d.expires > Date.now()) await this.receive(d.packet,true);
    else if (d.t === 'disconnected') this.online = false;
    else if (d.t === 'error') {
      const entry=[...this.outbox.values()].find(e=>e.packet?.id===d.id);
      if(entry && d.accepted) await this.accepted(entry);
      else if(entry){
        if(d.error==='Membership changed'){entry.packet=null;entry.status='queued';entry.nextAt=Date.now()+1000;}
        else {entry.status='failed';entry.error=d.error;this.updateStatus(entry.payload.mid,'failed');}
        await persist();
      } else if(d.error!=='Replay rejected') toast(t(d.error));
      if(d.fatal){this.online=false;this.joinError=d.error;this.sock.close();}
    } else if(d.t==='sent') {const entry=[...this.outbox.values()].find(e=>e.packet?.id===d.id);if(entry)await this.accepted(entry);}
    if (['ready','join','leave'].includes(d.t) && this.online) await this.flushOutbox();
    render();
  }
  async ensureDM() {
    const peer = this.members.get(this.peer); if (!peer) return;
    this.peerPub = peer.pubkey;
    if (this.peerSession === peer.hello.session && this.ratchet) return;
    if (!this.local.priv) { this.local = { ...keypair(), session:randomId() }; this.ratchet = null; this.online = false; this.sock.close(); await persist(); this.connect(); return; }
    this.peerSession = peer.hello.session; this.helloReplied = false;for(const e of this.outbox.values()){e.packet=null;e.nextAt=0;}
    const initiator = S.me.address.toLowerCase() < this.peer.toLowerCase();
    this.ratchet = new DoubleRatchet(pairKey(this.local,peer.hello,this.roomId),this.local,peer.hello.epk,initiator);
    await persist();
    if (initiator) await this.sendInternal({ type:'hello' });
  }
  packet(kind,to = null) { return { v:2,t:'packet',id:randomId(),from:S.me.address,to,ts:Date.now(),sid:this.local.session,kind }; }
  async transmit(p,body,guard=()=>{}) {
    Object.assign(p,body); p.sig = signPersonal(packetMessage(location.host,this.roomId,p),S.priv);
    this.seen.add(p.id); this.trimSeen(); await persist(); if(S.storageFault||S.locking)throw new Error(t('Messaging paused'));guard();this.sock.send(p); return p;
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
    if(this.kind==='room'&&this.admission&&!admitted(this.admission,this.roles,p.from))return;
    if (!validPacket(p) || p.to && p.to !== S.me.address || this.banned.has(p.from)) return;
    if (!fresh(p.ts) && !(history && this.offline && p.ts <= Date.now()+LIMITS.maxSkewMs && Date.now()-p.ts <= LIMITS.ttl)) return;
    if (recoverPersonal(packetMessage(location.host,this.roomId,p),p.sig).address !== p.from) return;
    if (this.kind === 'dm' && p.from !== this.peer && p.from !== S.me.address) return;
    if (this.seen.has(p.id)) { this.sock.send({ t:'ack',id:p.id }); return; }
    const ctx = context(this.roomId,p); let payload;
    if (p.kind === 'control') {
      if (p.header.action === 'kick' && isAddress(p.header.target) && canRemoveMember(this.roles||initialRoles(this.owner),p.from,p.header.target)) {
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
      if(!history&&this.members.get(p.from)?.hello.session!==p.sid)return;
      const chain = this.receivers.get(p.from+':'+p.sid+':'+p.header.epoch);
      if (!chain) { toast(t('Missing session key; ask the sender to reconnect')); return; }
      payload = JSON.parse(await chain.receive(p,ctx));
    } else if (p.kind === 'dm' && this.kind === 'dm' && p.sid === this.peerSession && this.ratchet) payload = JSON.parse(await this.ratchet.receive(p,ctx));
    else return;
    this.seen.add(p.id); this.trimSeen();
    if (p.kind !== 'key') {
      if(payload.type==='hello'||payload.type==='hello-ack')this.local.priv=null;
      else await this.displayPayload(p,payload,history);
    }
    await persist();this.sock.send({t:'ack',id:p.id});
    if(p.kind==='key')return;
    if(payload.type==='hello' && this.ratchet?.cks && !this.helloReplied){this.helloReplied=true;await this.sendInternal({type:'hello-ack'});}
    if(!(this.kind==='dm'&&S.privacy.blocked.includes(this.peer))&&this.shareReceipts&&['text','file'].includes(payload.type)&&p.from!==S.me.address)await this.sendInternal({type:'receipt',target:sidOK(payload.mid)?payload.mid:p.id}).catch(()=>{});
  }
  async displayPayload(p,payload,history = false) {
    if(this.kind==='dm'&&S.privacy.blocked.includes(this.peer)&&p.from!==S.me.address)return;
    if(['edit','retract'].includes(payload.type)){if(acceptMessageChange(this.messageChanges,this.msgs,p.from,payload,p.ts)){aiConnection.emit({type:'message_changed',conversationId:this.id,messageId:payload.target});}return;}
    if(payload.type==='receipt'){const m=this.msgs.find(x=>x.id===payload.target&&x.from===S.me.address);if(m){m.status='delivered';m.receivedBy=[...new Set([...(m.receivedBy||[]),p.from])];}return;}
    if (payload.type === 'typing') { if (!history) { this.typing.set(p.from,Date.now()+4000); setTimeout(render,4100); } return; }
    if (payload.type === 'reaction') { if (typeof payload.emoji !== 'string' || payload.emoji.length > 16) return; const msg = this.msgs.find(m=>m.id === payload.target); if (msg) { msg.reactions ||= {}; msg.reactions[p.from] = payload.emoji; } return; }
    if (payload.type === 'call') { if (!history) calls.receive(this,payload).catch(report); return; }
    if (!['text','file'].includes(payload.type)) return;
    if (payload.type === 'text' && (typeof payload.text !== 'string' || enc.encode(payload.text).length > LIMITS.maxPlain)) return;
    const mid=sidOK(payload.mid)?payload.mid:p.id,label=p.from+':'+mid;if(this.logicalSeen.has(label))return;
    this.logicalSeen.add(label);while(this.logicalSeen.size>3000)this.logicalSeen.delete(this.logicalSeen.values().next().value);
    const reply=sidOK(payload.replyTo)?payload.replyTo:null;
    this.msgs.push({ ...payload,replyTo:reply,from:p.from,id:mid,ts:p.ts,status:p.from===S.me.address?'queued':'received' });
    applyMessageChange(this.msgs.at(-1),this.messageChanges.get(changeKey(p.from,mid)));
    aiConnection.emit({type:'message',conversationId:this.id,messageId:mid});
    this.msgs=this.msgs.filter(m=>!this.history||m.ts>Date.now()-this.retention*86400000).slice(-(this.history?2000:500));
    if (S.active !== this.id && p.from !== S.me.address) this.unread++;
    if (!this.muted && p.from !== S.me.address && payload.text?.toLowerCase().includes('@'+S.me.address.toLowerCase())) toast(t('You were mentioned')+' · '+this.title);
    if (!this.muted && document.hidden && p.from !== S.me.address) document.title = '● KeyChat';
  }
  async sendInternal(payload) {
    if(this.kind==='dm'&&S.privacy.blocked.includes(this.peer)&&!['hello','hello-ack'].includes(payload.type))throw new Error(t('Unblock this person before messaging'));
    if (!this.online) throw new Error(t('Disconnected'));
    const text = JSON.stringify(payload); if (enc.encode(text).length > LIMITS.maxPlain+2048) throw new Error(t('Message too long'));
    const p = this.packet(this.kind === 'dm' ? 'dm' : 'group',this.kind === 'dm' ? this.peer : null);
    const chain = this.kind === 'dm' ? this.ratchet : this.sender;
    if (!chain || this.kind === 'dm' && !chain.cks) throw new Error(t('Waiting for the other person'));
    const encrypted = await chain.send(text,context(this.roomId,p),{ revision:this.revision }); await this.transmit(p,encrypted,()=>{if(this.kind==='dm'&&S.privacy.blocked.includes(this.peer)&&!['hello','hello-ack'].includes(payload.type))throw new Error(t('Unblock this person before messaging'));});
    if (['text','file','reaction'].includes(payload.type)) await this.displayPayload(p,payload); render(); return true;
  }
  ready() {return !S.locking&&!(this.kind==='dm'&&S.privacy.blocked.includes(this.peer))&&this.online&&!S.storageFault&&(this.kind==='dm'?!!this.ratchet?.cks:!!this.sender);}
  updateStatus(id,status) {const m=this.msgs.find(m=>m.id===id&&m.from===S.me.address);if(m&&m.status!=='delivered')m.status=status;}
  async accepted(entry) {this.outbox.delete(entry.payload.mid);this.updateStatus(entry.payload.mid,'relayed');await persist();}
  async enqueue(payload,guard=()=>{}) {
    guard();if(this.joinError)throw new Error(t(this.joinError));if(this.kind==='dm'&&S.privacy.blocked.includes(this.peer))throw new Error(t('Unblock this person before messaging'));if(S.storageFault)throw new Error(t('Messaging paused'));
    const mid=payload.mid||randomId();if(!sidOK(mid))throw new Error('Invalid message ID');
    if(this.outbox.has(mid)||this.logicalSeen.has(S.me.address+':'+mid))return {messageId:mid,status:this.msgs.find(m=>m.id===mid)?.status||'queued'};
    if(this.outbox.size>=100)throw new Error(t('Outbox full'));
    if(!this.ready()&&!S.vault)throw new Error(t('Save a local vault to queue messages while disconnected'));
    const entry={payload:{...payload,mid},createdAt:Date.now(),status:'queued',attempts:0,nextAt:0,packet:null};
    if(enc.encode(JSON.stringify(entry.payload)).length>LIMITS.maxPlain+2048)throw new Error(t('Message too long'));
    this.outbox.set(mid,entry);await this.displayPayload({id:mid,from:S.me.address,ts:entry.createdAt},entry.payload);await persist();
    await this.flushOutbox();render();return {messageId:mid,status:entry.status};
  }
  async flushOutbox() {
    if(!this.ready())return;
    for(const entry of this.outbox.values()) {
      if(entry.status==='failed'||entry.nextAt>Date.now())continue;
      if(entry.attempts>=8||Date.now()-entry.createdAt>LIMITS.ttl){entry.status='failed';this.updateStatus(entry.payload.mid,'failed');await persist();continue;}
      const old=entry.packet;
      if(!old||Date.now()-old.ts>90000||old.sid!==this.local.session||(this.kind==='room'&&old.header.revision!==this.revision)) {
        const p=this.packet(this.kind==='dm'?'dm':'group',this.kind==='dm'?this.peer:null),chain=this.kind==='dm'?this.ratchet:this.sender;
        Object.assign(p,await chain.send(JSON.stringify(entry.payload),context(this.roomId,p),{revision:this.revision}));
        p.sig=signPersonal(packetMessage(location.host,this.roomId,p),S.priv);entry.packet=p;this.seen.add(p.id);this.trimSeen();
      }
      entry.status='sending';entry.attempts++;entry.nextAt=Date.now()+Math.min(30000,2000*2**Math.min(entry.attempts,4));this.updateStatus(entry.payload.mid,'sending');
      await persist();if(S.storageFault||!this.ready())return;
      try{this.sock.send(entry.packet);}catch{entry.status='queued';this.updateStatus(entry.payload.mid,'queued');await persist();break;}
    }
    render();
  }
  retry(id) {return this.queue(async()=>{const e=this.outbox.get(id);if(!e)return;e.status='queued';e.attempts=0;e.nextAt=0;this.updateStatus(id,'queued');await persist();await this.flushOutbox();});}
  sendPayload(payload,guard) {return this.queue(()=>['text','file','edit','retract'].includes(payload.type)?this.enqueue(payload,guard):this.sendInternal(payload));}

  async refreshJoinRequests(){
    if(this.kind!=='room'||!this.online||!this.roles||!managesGroup(this.roles,S.me.address)){this.joinRequests=[];return;}
    const result=await this.sock.request('group_admission_get');this.joinRequests=result.pending;render();
  }
  async changeAdmission(action,target=null,mode=null){
    if(this.kind!=='room'||!this.online||!this.admission)throw new Error(t('Disconnected'));
    const change={action,target,mode,members:action==='mode'?[...this.members.keys()]:[],version:this.admission.version,previous:admissionDigest(this.admission),roleVersion:this.roles.version,id:randomId(),ts:Date.now()};
    const result=await this.sock.request('group_admission',{change,sig:signPersonal(admissionMessage(location.host,this.roomId,change),S.priv)});this.joinRequests=result.pending;render();
  }
  async changeRole(action,target){
    if(this.kind!=='room'||!this.online)throw new Error(t('Disconnected'));
    const roles=this.roles||initialRoles(this.owner),change={action,target,version:roles.version,previous:roleDigest(roles),id:randomId(),ts:Date.now()};
    await this.sock.request('group_roles',{change,sig:signPersonal(roleMessage(location.host,this.roomId,change),S.priv)});
  }
  async control(action,target = null) {
    return this.queue(async()=>{ const p = this.packet('control'); const header = { action,target }; const body = await encrypt(random(32),'{}',context(this.roomId,p)+canonical(header)); await this.transmit(p,{ header,...body }); });
  }
}
async function openRoom() {
  if ($('#roomOffline').checked && !S.vault) throw new Error(t('Save your identity in a vault before enabling offline delivery'));
  const name = $('#roomName').value.trim(); const { roomId,root } = await roomSecrets(name,$('#roomPass').value);
  const id = 'room:'+roomId;
  if (!S.convs.has(id)) { const c = new Conv({ kind:'room',roomId,root,title:name,offline:$('#roomOffline').checked,approvalChoice:$('#roomApproval').checked,maxMembers:Number($('#roomLimit').value) }); S.convs.set(id,c); await persist(); c.connect(); }
  $('#roomPass').value = ''; activate(id); $('#roomDialog').close();
}
async function openDM(peer,offline = false,sendInvite = true) {
  if(peer.startsWith('@')) {const profile=await lookupPublicProfile(peer);peer=profile.address;}
  if (!isAddress(peer)) peer = await resolveENS(peer);
  peer = toChecksum(peer);if(S.privacy.blocked.includes(peer))throw new Error(t('Unblock this person before messaging')); if (peer === S.me.address) throw new Error(t('Choose another identity'));
  if (offline && !S.vault) throw new Error(t('Save your identity in a vault before enabling offline delivery'));
  const roomId = dmRoomIdOf(S.me.address,peer),id = 'dm:'+roomId;
  if (!S.convs.has(id)) { const c = new Conv({ kind:'dm',roomId,peer,title:peer,offline,maxMembers:2 }); S.convs.set(id,c); await persist(); c.connect(); if(S.privacy.mode==='known'&&!S.privacy.allowed.includes(peer))await savePrivacy({...S.privacy,allowed:[...S.privacy.allowed,peer]});if (sendInvite) await invite(c); }
  activate(id); $('#dmDialog').close();
}
async function invite(c) {
  if(S.privacy.blocked.includes(c.peer))throw new Error(t('Unblock this person before messaging'));
  const body = { id:randomId(),from:S.me.address,to:c.peer,ts:Date.now(),offline:c.offline };
  const sig = signPersonal(inviteMessage(location.host,body),S.priv), token = await human('invite');
  const r = await fetch('/api/v2/inbox/'+c.peer+'/ping',{ method:'POST',headers:{ 'Content-Type':'application/json','X-Turnstile-Token':token },body:JSON.stringify({ ...body,sig }) });
  const result = await r.json(); if (!r.ok) throw new Error(result.error);
  toast(result.delivered ? t('Invitation delivered') : result.pushed ? t('Private notification sent') : t('Invitation not delivered; the recipient may be offline or not accepting invitations'));
}
function connectInbox() {
  const owner=S.me.address;let loaded;S.privacyReady=new Promise(resolve=>loaded=resolve);
  const local = keypair(), session = randomId();
  const socket = S.inbox = new Socket('/api/v2/inbox/'+owner+'/ws',()=>({ epk:local.pub,session,kind:'inbox',offline:false }),async d=>{
    if(S.inbox!==socket||S.me?.address!==owner){loaded(false);return;}
    if(d.fatal){loaded(false);return;}
    if(d.t==='ready'){S.privacyReady=socket.request('privacy_get').then(async({policy})=>{if(S.inbox!==socket||S.me?.address!==owner){loaded(false);return false;}S.privacy=normalizeInvitePolicy(policy);loaded(true);render();return true;}).catch(error=>{loaded(false);report(error);return false;});return;}
    if (d.t !== 'invite' || S.invites.has(d.id)) return;
    const { t:ignore, sig, history,...body } = d;
    if (!fresh(body.ts) && !(history && Date.now()-body.ts < LIMITS.ttl && body.ts <= Date.now())) return;
    try { if (body.to !== S.me.address || recoverPersonal(inviteMessage(location.host,body),sig).address !== body.from) return; } catch { return; }
    if(!await S.privacyReady||S.inbox!==socket||S.me?.address!==owner||!permitsInvite(S.privacy,body.from))return;
    S.invites.add(d.id);
    const box = el('div','invite');box.dataset.sender=body.from; box.append(avatar(body.from),el('span','',nameOf(body.from)+' · '+t('Private invitation')+(body.offline ? ' · 24h' : '')));
    const yes = el('button','primary',t('Accept')), no = el('button','quiet',t('Dismiss'));
    yes.onclick = run(async()=>{ await openDM(body.from,!!body.offline,false); box.remove(); }); no.onclick = ()=>box.remove(); box.append(yes,no); $('#invites').append(box);
  });
}
function activate(id) {S.reply=null;$('#replyBar').hidden=true;$('#messageSearch').value=''; S.active = id; const c = S.convs.get(id); if (c) {S.showArchived=c.archived;c.unread = 0;$('#text').value=c.draft||'';} document.body.classList.add('chatting'); render(); $('#text').focus(); }
function conversationView(archived){
 S.showArchived=archived;const current=S.convs.get(S.active);
 if(!current||current.archived!==archived){const next=[...S.convs.values()].find(c=>c.archived===archived);if(next)activate(next.id);else {S.active=null;S.reply=null;$('#text').value='';$('#replyBar').hidden=true;document.body.classList.remove('chatting');}}
 render();
}
let queued = false;
function render() {
  renderResumeUpload(); if (queued) return; queued = true; requestAnimationFrame(()=>{ queued = false; draw(); }); }
function draw() {
  if (!S.me||S.locking) return;
  const archived=[...S.convs.values()].filter(c=>c.archived),unread=archived.reduce((n,c)=>n+(c.muted?0:c.unread),0);
  $('#archiveCount').textContent=String(archived.length);$('#archiveUnread').textContent=String(unread);$('#archiveUnread').hidden=!unread;
  $('#activeConversations').setAttribute('aria-pressed',String(!S.showArchived));$('#archivedConversations').setAttribute('aria-pressed',String(S.showArchived));
  const list = $('#convs'); list.replaceChildren(); const search = $('#search').value.toLowerCase();
  for (const c of [...S.convs.values()].sort((a,b)=>Number(b.pinned)-Number(a.pinned))) {
    if(c.archived!==S.showArchived)continue;
    const title = c.kind === 'dm' ? nameOf(c.peer) : c.title;
    if (!title.toLowerCase().includes(search)) continue;
    const button = el('button','conversation'+(c.id === S.active ? ' selected' : '')); button.append(avatar(c.peer || c.roomId));
    const info = el('span','conversation-info'); info.append(el('strong','',title),el('small','',c.msgs.at(-1)?.text?.slice(0,45) || (c.offline ? t('Offline delivery · 24h') : t('Live only')))); button.append(info);
    if(c.pinned||c.muted)info.append(el('small','', [c.pinned?t('Pinned'):'',c.muted?t('Muted'):''].filter(Boolean).join(' · ')));
    if (c.unread&&!c.muted) button.append(el('span','badge',String(c.unread))); button.onclick = ()=>activate(c.id); list.append(button);
  }
  const c = S.convs.get(S.active); $('#empty').hidden = !!c; $('#chat').hidden = !c; if (!c) return;
  $('#chatTitle').textContent = c.kind === 'dm' ? nameOf(c.peer) : c.title;
  const blocked=c.kind==='dm'&&S.privacy.blocked.includes(c.peer);
  const ready = !blocked&&(c.kind === 'dm' ? !!c.ratchet?.cks : !!c.sender);
  $('#chatStatus').textContent = blocked?t('Person blocked'):!c.online ? t(c.joinError||'Connecting…') : !ready ? t('Waiting for the other person') : t('End-to-end encrypted')+' · '+(c.offline ? '24h' : t('Live only'));
  $('#retryGroupJoin').hidden=c.kind!=='room'||!c.joinError;
  $('#send').disabled = !!c.joinError || blocked || S.storageFault || !(ready&&c.online||S.vault); $('#attach').disabled = !(ready && c.online && S.config.files);$('#recordVoice').disabled=$('#attach').disabled||!globalThis.MediaRecorder;
  for (const id of ['audioCall','videoCall','safety','nickname','inviteAgain']) $('#'+id).hidden = c.kind !== 'dm';
  $('#audioCall').disabled = $('#videoCall').disabled = !(ready && c.online && S.config.features?.calls!==false);
  const box = $('#messages'), bottom = box.scrollHeight-box.scrollTop-box.clientHeight < 80; box.replaceChildren();
  if (!c.msgs.length) { const note = el('div','conversation-start'); note.append(el('span','shield','◇'),el('h3','',t('Your conversation stays yours')),el('p','',c.offline ? t('Encrypted delivery for 24 hours. Keys stay on your device.') : t('Messages are relayed live. Nothing is queued on the server.'))); box.append(note); }
  const page=messagePage(c.msgs.filter(m=>!c.history||m.ts>Date.now()-c.retention*86400000),{before:c.pageBefore,query:$('#messageSearch').value});const visible=page.messages;
  if(page.older||page.hasNewer){const navigation=el('div','history-navigation');if(page.older){const older=el('button','secondary',t('Older messages'));older.onclick=()=>{c.pageBefore=page.older;render();box.scrollTop=0;};navigation.append(older);}navigation.append(el('span','',`${page.start+1}–${page.end} / ${page.total}`));if(page.hasNewer){const newer=el('button','secondary',t('Newer messages'));newer.onclick=()=>{c.pageBefore=page.newer;render();box.scrollTop=0;};const latest=el('button','quiet',t('Latest messages'));latest.onclick=()=>{c.pageBefore=null;render();box.scrollTop=box.scrollHeight;};navigation.append(newer,latest);}box.append(navigation);}
  for (const m of visible) {
    const mine = m.from === S.me.address, row = el('article','message'+(mine ? ' mine' : ''));
    if (!mine) row.append(avatar(m.from)); const body = el('div','message-body');
    if (!mine && c.kind === 'room') body.append(el('small','sender',nameOf(m.from)));
    const bubble = el('div','bubble');
    if(m.retracted){bubble.textContent=t('Message retracted');}
    else if (m.type === 'file') { const b = el('button','file-card','↧ '+m.name+' · '+Math.ceil(m.size/1024)+' KB'); b.onclick = run(()=>attachmentTask(options=>downloadFile(m,options)));bubble.append(b);if(canPreview(m)){const preview=el('button','text-button',t('Preview image'));preview.onclick=run(()=>attachmentTask(async(options,guard)=>{const image=await previewFile(m,options);guard();clearPreview();previewURL=URL.createObjectURL(image.blob);$('#previewImage').src=previewURL;$('#previewImage').alt=m.name;$('#previewName').textContent=m.name;$('#imagePreviewDialog').showModal();}));bubble.append(preview);} if(canPreviewVideo(m)){const preview=el('button','text-button',t('Preview video'));preview.onclick=run(()=>attachmentTask(async(options,guard)=>{const blob=await previewVideo(m,options);guard();clearVideo();videoURL=URL.createObjectURL(blob);$('#videoPlayer').src=videoURL;$('#videoPreviewName').textContent=m.name;$('#videoPreviewDialog').showModal();}));bubble.append(preview);} if(m.voice===true){const play=el('button','text-button',t('Play voice message'));play.onclick=run(()=>attachmentTask(async(options,guard)=>{const raw=await readAttachment(m,options);try{const mime=audioType(raw);guard();clearAudio();audioURL=URL.createObjectURL(new Blob([raw],{type:mime}));$('#audioPlayer').src=audioURL;$('#audioPreviewDialog').showModal();}finally{raw.fill(0);}}));bubble.append(play);}bubble.append(el('small','',t('Encrypted attachment · expires in 24h'))); }
    else {
      bubble.innerHTML = DOMPurify.sanitize(marked.parse(m.text || '',{ breaks:true, async:false }),{ ALLOWED_TAGS:['p','br','strong','em','del','code','pre','blockquote','ul','ol','li','a'], ALLOWED_ATTR:['href','title'] });
      for (const a of bubble.querySelectorAll('a')) { if (!/^https?:\/\//i.test(a.getAttribute('href') || '')) a.removeAttribute('href'); a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    }
    const statuses={queued:'Queued',sending:'Sending…',relayed:'Relay accepted',delivered:'Received by a device',failed:'Not delivered',received:'Verified'};
    const meta = el('div','message-meta',new Date(m.ts).toLocaleTimeString([],{ hour:'2-digit',minute:'2-digit' })+' · '+t(statuses[m.status]||'Verified'));
    if(m.edited&&!m.retracted)meta.append(el('span','',t('Edited')));
    if(mine&&!m.retracted){const edit=el('button','text-button',t('Edit or retract'));edit.onclick=()=>{editTarget={conv:c,id:m.id};$('#editMessageText').value=m.type==='text'?m.text:'';$('#editMessageText').hidden=$('#saveMessageEdit').hidden=m.type!=='text';$('#editMessageDialog').showModal();};meta.append(edit);}
    if(mine&&m.status==='failed'){const retry=el('button','text-button',t('Retry'));retry.onclick=run(()=>c.retry(m.id));meta.append(retry);}
    const reply=el('button','text-button',t('Reply'));reply.onclick=()=>{S.reply=m.id;$('#replyBar').hidden=false;$('#replyLabel').textContent=(m.text||m.name||'').slice(0,100);$('#text').focus();};meta.append(reply);
    if(m.replyTo){const original=c.msgs.find(x=>x.id===m.replyTo);bubble.prepend(el('blockquote','reply-preview',original?(original.text||original.name||'').slice(0,160):t('Original message unavailable')));}
    const react = el('button','react-button','♡');react.disabled=!!m.retracted; react.title = t('React'); react.onclick = run(()=>c.sendPayload({ type:'reaction',target:m.id,emoji:'❤️' })); meta.append(react);
    if (m.reactions) meta.append(el('span','reactions',Object.values(m.reactions).join(' ')));
    body.append(bubble,meta); row.append(body); box.append(row);
  }
  if (bottom) box.scrollTop = box.scrollHeight;
  $('#typing').textContent = [...c.typing].filter(([,until])=>until > Date.now()).map(([a])=>nameOf(a)).join(', ')+( [...c.typing.values()].some(x=>x > Date.now()) ? ' '+t('is typing…') : '');
  renderAdmission(c);
  $('#membersList').replaceChildren();
  for (const [a,m] of new Map([...(c.roles?.admins||[]).map(a=>[a,{online:false}]),...c.members])) {
    const row = el('div','member-row'); row.append(avatar(a)); const info = el('button','member-name',a === S.me.address ? t('You') : nameOf(a)); info.title = a;
    info.onclick = run(()=>{ if (a !== S.me.address) return openDM(a); }); row.append(info,el('span','presence'+(m.online ? ' online' : '')));
    if(c.kind==='room'){
      const roles=c.roles||initialRoles(c.owner);row.dataset.address=a;
      row.append(el('span','group-role',t(a===roles.owner?'Group owner':roles.admins.includes(a)?'Administrator':'Member')));
      if(canRemoveMember(roles,S.me.address,a)){const kick=el('button','quiet',t('Remove'));kick.onclick=run(()=>c.control('kick',a));row.append(kick);}
      if(roles.owner===S.me.address&&a!==S.me.address){
        const role=el('button','quiet',t(roles.admins.includes(a)?'Revoke administrator':'Make administrator'));role.disabled=!c.online;role.onclick=run(()=>c.changeRole(roles.admins.includes(a)?'revoke':'grant',a));
        const transfer=el('button','quiet',t('Transfer ownership'));transfer.disabled=!c.online||!c.members.has(a);transfer.onclick=()=>{const dialog=$('#transferOwnerDialog');dialog.dataset.address=a;dialog.dataset.conversation=c.id;$('#transferOwnerAddress').textContent=a;dialog.showModal();};row.append(role,transfer);
      }
    }
    $('#membersList').append(row);
  }
}
function renderAdmission(c){
 const group=c.kind==='room',manager=group&&c.roles&&managesGroup(c.roles,S.me.address);
 $('#groupAdmissionPanel').hidden=!group;$('#groupAdmissionToggle').hidden=!group||c.owner!==S.me.address;
 $('#groupApprovalEnabled').value=c.admission?.mode||'open';$('#groupApprovalEnabled').disabled=!c.online;
 $('#groupAdmissionStatus').textContent=t(c.admission?.mode==='invite'?'This group requires an invitation':c.admission?.mode==='approval'?'New members need approval':'Anyone with the room details can join');
 $('#groupInviteForm').hidden=!manager||!['approval','invite'].includes(c.admission?.mode);$('#groupInviteSubmit').disabled=!c.online||(c.admission?.version||0)>=MAX_ADMISSION_CHANGES;
 $('#unusedApprovalsSection').hidden=!manager||!['approval','invite'].includes(c.admission?.mode);$('#unusedApprovals').replaceChildren();
 if(manager&&['approval','invite'].includes(c.admission?.mode))for(const address of c.admission.approved){if(c.members.has(address)||managesGroup(c.roles,address))continue;const row=el('div','member-row');row.dataset.address=address;row.append(el('span','member-name',address));const button=el('button','quiet',t('Revoke approval'));button.disabled=!c.online||c.admission.version>=MAX_ADMISSION_CHANGES;button.onclick=run(()=>c.changeAdmission('revoke',address));row.append(button);$('#unusedApprovals').append(row);}
 for(const id of ['approvalRetryHint','joinRequestsHeading','joinRequestsHint','joinRequests'])$('#'+id).hidden=c.admission?.mode!=='approval';
 $('#joinRequests').replaceChildren();$('#joinRequestsSection').hidden=!manager;
 const pending=(c.joinRequests||[]).filter(x=>x.expires>Date.now());$('#joinRequestCount').textContent=String(pending.length);$('#groupApprovalBudget').textContent=t('Approval actions remaining')+': '+(MAX_ADMISSION_CHANGES-(c.admission?.version||0));
 for(const request of pending){const row=el('div','member-row');row.dataset.address=request.address;row.append(el('span','member-name',request.address));for(const [action,label]of [['approve','Approve join'],['reject','Decline join']]){const button=el('button','quiet',t(label));button.disabled=!c.online;button.onclick=run(()=>c.changeAdmission(action,request.address));row.append(button);}$('#joinRequests').append(row);}
}
function renderPasswordField(){const visible=$('#saveMode').value==='password'||!!vaultInfo();$('#localPassword').hidden=!visible;$('label[for=localPassword]').hidden=!visible;}
function renderVault() { renderPasswordField();const v = vaultInfo(); $('#unlock').hidden = !v; $('#forget').hidden = !v; $('#unlock').textContent = v?.mode === 'passkey' ? t('Unlock with Passkey') : t('Unlock saved identity'); $('#migrate').hidden = !legacyKey(); }
function callMediaChanged(state){
 $('#callShare').textContent=t(state.sharing?'Stop sharing':'Share screen');$('#callShare').disabled=state.busy||!calls.stream?.getVideoTracks().length||!navigator.mediaDevices?.getDisplayMedia;
 $('#callShare').setAttribute('aria-pressed',String(state.sharing));$('#screenShareHint').hidden=!state.sharing;
 $('#callCamera').disabled=state.sharing||state.busy||!calls.stream?.getVideoTracks().length;
 $('#callMicInput').disabled=state.busy||state.sharing;$('#callCameraInput').disabled=state.busy||state.sharing||!calls.stream?.getVideoTracks().length;
}
async function chooseCallDevices(){
 const media=calls.media;if(!media)return;const devices=await navigator.mediaDevices.enumerateDevices();if(calls.media!==media)return;
 for(const [kind,id] of [['audioinput','callMicInput'],['videoinput','callCameraInput'],['audiooutput','callSpeakerOutput']]){
  const select=$('#'+id);select.replaceChildren();for(const device of devices.filter(d=>d.kind===kind)){const option=document.createElement('option');option.value=device.deviceId;option.textContent=device.label||t(kind==='audioinput'?'Microphone':'Camera');select.append(option);}
  const track=media.stream.getTracks().find(t=>t.kind===(kind==='audioinput'?'audio':'video'));select.value=track?.getSettings().deviceId||'';
 }
 $('#callSpeakerOutput').disabled=typeof $('#remoteVideo').setSinkId!=='function';$('#callDeviceOptions').hidden=false;media.notify();
}
const calls = new Calls({ mediaChanged:callMediaChanged, show:(local,remote)=>{ $('#callPanel').hidden = false; $('#localVideo').srcObject = local; if (remote) { $('#remoteVideo').srcObject = remote; $('#remoteVideo').play().catch(()=>{}); } }, status:message=>{$('#callStatus').textContent=t(message);$('#callRelay').textContent=S.config.turn?'':t('Relay unavailable; some networks may not connect');}, end:reason=>{if(reason)toast(t(reason));for(const box of document.querySelectorAll('.call-invite'))box.remove(); $('#callPanel').hidden = true;$('#callDeviceOptions').hidden=true;$('#callQuality').textContent='';$('#screenShareHint').hidden=true;$('#callMute').textContent=t('Mute microphone'); $('#localVideo').srcObject = null; $('#remoteVideo').srcObject = null; }, ask:(conv,msg,accept)=>{
  if(S.privacy.blocked.includes(conv.peer)){accept(false).catch(()=>{});return;}
  const box = el('div','invite call-invite'); box.append(el('span','',nameOf(conv.peer)+' · '+t(msg.video ? 'Incoming video call' : 'Incoming voice call')));
  const yes = el('button','primary',t('Accept')),no = el('button','quiet',t('Decline')); yes.onclick = ()=>{ box.remove(); accept(true); }; no.onclick = ()=>{ box.remove(); accept(false); }; box.append(yes,no); $('#invites').append(box); setTimeout(()=>box.remove(),60000);
} });
let readingCallQuality=false;
setInterval(async()=>{const pc=calls.pc;if(!pc||readingCallQuality)return;readingCallQuality=true;try{const quality=callQuality(await pc.getStats());if(calls.pc!==pc)return;$('#callQuality').textContent=[t(quality.route==='relay'?'Relay connection':quality.route==='direct'?'Direct connection':'Connection details pending'),quality.rttMs===null?'':t('Round trip')+': '+quality.rttMs+' ms',quality.lossPercent===null?'':t('Packet loss')+': '+quality.lossPercent+'%',t('Jitter')+': '+quality.jitterMs+' ms'].filter(Boolean).join(' · ');}catch{}finally{readingCallQuality=false;}},2000);
const agentSDK=new ChatAgentSDK({account:()=>S.locking?null:S.me?.address,conversations:()=>S.convs,persist,changed:c=>{if(S.active===c.id)$('#text').value=c.draft;render();}});
const aiConnection=new AgentConnection(agentSDK,connected=>{$('#aiStatus').textContent=t(connected?'AI connected':'AI disconnected');});
setInterval(()=>{if(agentSDK.grant&&!agentSDK.status().authorized)aiConnection.disconnect();},1000);
async function lookupPublicProfile(value) {
  const username=value.trim().replace(/^@/,'').toLowerCase();
  if(!/^[a-z][a-z0-9_]{2,31}$/.test(username))throw new Error(t('Invalid username'));
  const result=await S.inbox.request('lookup',{username});
  if(!result.profile)throw new Error(t('Username not found'));
  const {sig,pubkey,reserveUntil,...profile}=result.profile;
  const who=recoverPersonal(profileMessage(location.host,profile),sig);
  if(!profile.public||profile.username!==username||profile.expires<=Date.now()||who.address!==profile.address||who.pubkey!==pubkey)throw new Error(t('Invalid profile signature'));
  return profile;
}
async function savePrivacy(policy){
  const normalized=normalizeInvitePolicy(policy);const result=await S.inbox.request('privacy_set',{policy:normalized});
  S.privacy=normalizeInvitePolicy(result.policy);
  for(const box of document.querySelectorAll('.invite[data-sender]'))if(!permitsInvite(S.privacy,box.dataset.sender))box.remove();
  if(calls.conv&&S.privacy.blocked.includes(calls.conv.peer))calls.close();
  for(const c of S.convs.values())if(c.kind==='dm'&&S.privacy.blocked.includes(c.peer))for(const entry of c.outbox.values()){entry.status='failed';c.updateStatus(entry.payload.mid,'failed');}
  await persist();render();
}
function showPrivacy(){
  $('#inviteMode').value=S.privacy.mode;const list=$('#blockedPeople');list.replaceChildren();
  for(const address of S.privacy.blocked){const row=el('div','button-row'),label=el('code','address',address),button=el('button','secondary',t('Unblock'));button.type='button';button.onclick=run(async()=>{await savePrivacy({...S.privacy,blocked:S.privacy.blocked.filter(a=>a!==address)});showPrivacy();});row.append(label,button);list.append(row);}
}
let voice=null,voiceBlob=null,voiceURL=null,voiceConv=null,audioURL=null;
function clearAudio(){const player=$('#audioPlayer');player.pause();player.removeAttribute('src');player.load();if(audioURL)URL.revokeObjectURL(audioURL);audioURL=null;}
function clearVoice(){voice?.close();voice=null;voiceBlob=null;voiceConv=null;$('#voicePlayer').pause();$('#voicePlayer').removeAttribute('src');$('#voicePlayer').load();if(voiceURL)URL.revokeObjectURL(voiceURL);voiceURL=null;}
async function startVoice(){
 if(calls.pc||calls.offering||calls.incoming)throw new Error(t('Finish the call before recording'));
 const c=S.convs.get(S.active);if(!c||S.locking||!S.me)return;clearVoice();voiceConv=c;const owner=S.me.address;
 $('#voiceSend').disabled=true;$('#voiceStop').disabled=true;$('#voicePlayer').hidden=true;$('#voiceDialog').showModal();
 const recording=voice=new VoiceRecorder({changed:phase=>{if(voice!==recording)return;$('#voiceState').textContent=t(phase);$('#voiceStop').disabled=phase!=='Recording voice';},ready:blob=>{if(voice!==recording||S.locking||S.me?.address!==owner)return;voiceBlob=blob;voiceURL=URL.createObjectURL(blob);$('#voicePlayer').src=voiceURL;$('#voicePlayer').hidden=false;$('#voiceState').textContent=t('Review before sending');$('#voiceSend').disabled=false;$('#voiceStop').disabled=true;},failed:error=>{if(voice!==recording)return;$('#voiceDialog').close();report(error);}});
 try{await recording.start();}catch(error){if(voice===recording)$('#voiceDialog').close();throw error;}
}
function renderResumeUpload(){const plan=S.pendingUpload;$('#resumeUploadPanel').hidden=!plan||!S.me||S.locking;if(plan)$('#resumeUploadName').textContent=plan.name;$('#resumeUpload').disabled=$('#discardUpload').disabled=!!transfer;}
let transfer=null,previewURL=null,videoURL=null;
function clearVideo(){const player=$('#videoPlayer');player.pause();player.removeAttribute('src');player.load();if(videoURL)URL.revokeObjectURL(videoURL);videoURL=null;$('#videoPreviewName').textContent='';}
function clearPreview(){if(previewURL)URL.revokeObjectURL(previewURL);previewURL=null;$('#previewImage').removeAttribute('src');$('#previewImage').alt='';$('#previewName').textContent='';}
function cancelTransfer(){transfer?.controller.abort();transfer=null;$('#transferPanel').hidden=true;renderResumeUpload();}
async function attachmentTask(task){
 if(!S.me||S.locking)return;if(transfer)throw new Error(t('Finish or cancel the current transfer first'));
 const operation={controller:new AbortController(),owner:S.me.address};transfer=operation;renderResumeUpload();$('#cancelTransfer').disabled=false;$('#transferPanel').hidden=false;
 const guard=()=>{checkCancelled(operation.controller.signal);if(transfer!==operation||S.me?.address!==operation.owner||S.locking)throw new DOMException('Cancelled','AbortError');};
 const options={signal:operation.controller.signal,onProgress:({phase,loaded,total})=>{if(transfer!==operation)return;$('#transferLabel').textContent=t(phase)+(total?' · '+Math.min(100,Math.floor(loaded/total*100))+'%':'');if(total)$('#transferProgress').value=loaded/total;else $('#transferProgress').removeAttribute('value');}};
 try{await task(options,guard);}catch(error){if(error.name==='AbortError'){if(S.me&&!S.locking)toast(t('Cancelled'));}else throw error;}finally{if(transfer===operation){transfer=null;$('#transferPanel').hidden=true;renderResumeUpload();}}
}
const idleLock=new IdleLock(()=>{logout().catch(report);});
setInterval(()=>idleLock.check(),1000);
let pendingContact=null,editTarget=null;
function renderContacts(){
 const box=$('#contactList');box.replaceChildren();const query=$('#contactSearch').value.trim().toLowerCase();
 for(const contact of S.contacts.filter(c=>(c.address+' '+c.name).toLowerCase().includes(query))){const row=el('div','contact-row'),label=el('div','');label.append(el('strong','',contact.name||short(contact.address)),el('small','address',contact.address));
 const edit=el('button','text-button',t('Edit contact'));edit.onclick=()=>{$('#contactAddress').value=contact.address;$('#contactName').value=contact.name;};
 const chat=el('button','secondary',t('Message contact'));chat.onclick=run(async()=>{$('#contactsDialog').close();$('#dmAddr').value=contact.address;$('#dmDialog').showModal();});
 const remove=el('button','quiet',t('Remove contact'));remove.onclick=run(async()=>{S.contacts=S.contacts.filter(c=>c.address!==contact.address);await persist();renderContacts();render();});row.append(label,edit,chat,remove);box.append(row);}
}
async function showContactCode(){
 const owner=S.me;if(!owner||S.locking)return;const link=contactLink(owner.address,location.origin);$('#contactLink').value=link;await QRCode.toCanvas($('#contactQR'),link,{width:256,margin:4,errorCorrectionLevel:'M'});if(S.me!==owner||S.locking)return;$('#contactQRDialog').showModal();
}
let backupBusy=false,backupEpoch=0;
function clearHistoryBackupUI(){backupEpoch++;$('#backupPassword').type='password';$('#backupPassword').value='';$('#historyBackupFile').value='';$('#importedHistory').replaceChildren();$('#historyArchiveList').replaceChildren();}
function renderHistoryArchives(){
 const list=$('#historyArchiveList');list.replaceChildren();$('#importedHistory').replaceChildren();
 for(const item of S.importedArchives){const row=el('div','button-row'),open=el('button','secondary',new Date(item.archive.createdAt).toLocaleString()),remove=el('button','quiet',t('Delete imported archive'));
 open.onclick=()=>{const box=$('#importedHistory');box.replaceChildren();for(const c of item.archive.conversations){const section=el('section','backup-conversation');section.append(el('h3','',c.title));let shown=0;const more=el('button','text-button',t('Show more messages')),messages=el('div','');const append=()=>{for(const m of c.messages.slice(shown,shown+100)){const line=el('p','');line.append(el('small','',new Date(m.ts).toLocaleString()+' · '+short(m.from)),el('span','',m.type==='text'?m.text:t('Attachment reference only')+': '+m.name));messages.append(line);}shown+=100;more.hidden=shown>=c.messages.length;};more.onclick=append;append();section.append(messages,more);box.append(section);}};
 remove.onclick=run(async()=>{S.importedArchives=S.importedArchives.filter(x=>x!==item);await persist();renderHistoryArchives();});row.append(open,remove);list.append(row);}
}
async function historyBackupOperation(action){
 if(backupBusy)return;if(!S.me||S.locking)return;const owner=S.me,epoch=backupEpoch,password=$('#backupPassword').value;backupBusy=true;$('#historyExport').disabled=$('#historyImport').disabled=true;
 const guard=()=>{if(S.me!==owner||S.locking||epoch!==backupEpoch)throw new Error(t('Cancelled'));};
 try{
  if(action==='export'){
   const source=historyArchive(owner.address,[...S.convs.values()]);const sealed=await sealHistory(source,password);guard();const url=URL.createObjectURL(new Blob([sealed],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='keychat-history.kch';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }else{
   if(!S.vault)throw new Error(t('Save a local vault first'));const file=$('#historyBackupFile').files[0];if(!file)return;if(file.size>8*1024*1024)throw new Error(t('History backup is too large'));const source=await file.text();guard();const item=await openHistory(source,password,owner.address);guard();
   if(!S.importedArchives.some(x=>x.id===item.id)){if(S.importedArchives.length>=3)throw new Error(t('Delete an imported archive before adding another'));S.importedArchives.push(item);await persist();guard();}renderHistoryArchives();toast(t('History imported as a read-only archive'));
  }
 }finally{$('#backupPassword').value='';$('#historyBackupFile').value='';backupBusy=false;$('#historyExport').disabled=$('#historyImport').disabled=false;}
}
function bind() {
  $('#saveMode').addEventListener('change',renderPasswordField);
  $('#editMessageDialog').addEventListener('close',()=>{editTarget=null;$('#editMessageText').value='';});
  const changeMessage=async type=>{const target=editTarget;if(!target)return;const c=target.conv,m=c.msgs.find(m=>m.id===target.id&&m.from===S.me?.address);if(!m||m.retracted||S.convs.get(c.id)!==c)throw new Error(t('Original message unavailable'));const text=$('#editMessageText').value.trim(),revision=Math.max(m.editRevision||0,c.messageChanges.get(changeKey(m.from,m.id))?.revision||0)+1;if(type==='edit'&&(!text||enc.encode(text).length>LIMITS.maxPlain))throw new Error(t('Message too long'));await c.sendPayload({type,target:m.id,revision,...(type==='edit'?{text}:{})});$('#editMessageDialog').close();render();};
  $('#editMessageForm').onsubmit=run(()=>changeMessage('edit'));$('#retractMessage').onclick=run(()=>changeMessage('retract'));

  $('#contactQRDialog').addEventListener('close',()=>{$('#contactLink').value='';const canvas=$('#contactQR');canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);});
  $('#contacts').onclick=()=>{renderContacts();$('#contactsDialog').showModal();};$('#contactSearch').oninput=renderContacts;$('#myContactQR').onclick=run(showContactCode);$('#copyContactLink').onclick=run(()=>navigator.clipboard.writeText($('#contactLink').value));
  $('#contactForm').onsubmit=run(async()=>{const address=contactAddress($('#contactAddress').value,location.origin),name=$('#contactName').value.trim();if(address===S.me.address)throw new Error(t('Choose another person'));const contacts=S.contacts.filter(c=>c.address!==address);contacts.push({address,name});S.contacts=normalizeContacts(contacts);await persist();$('#contactAddress').value='';$('#contactName').value='';renderContacts();render();});
  $('#historyBackup').onclick=()=>{renderHistoryArchives();$('#historyBackupDialog').showModal();};$('#historyBackupDialog').addEventListener('close',clearHistoryBackupUI);
  $('#generateRecoveryCode').onclick=()=>{$('#backupPassword').value=newRecoveryCode();$('#backupPassword').type='text';};$('#historyExport').onclick=run(()=>historyBackupOperation('export'));$('#historyImport').onclick=run(()=>historyBackupOperation('import'));
  $('#recordVoice').onclick=run(startVoice);$('#voiceStop').onclick=()=>voice?.stop();$('#voiceDialog').addEventListener('close',clearVoice);$('#audioPreviewDialog').addEventListener('close',clearAudio);
  $('#voiceSend').onclick=run(async()=>{const blob=voiceBlob,c=voiceConv;if(!blob||!c)return;const extension=blob.type.includes('mp4')?'m4a':blob.type.includes('ogg')?'ogg':'webm';const file=new File([blob],'voice.'+extension,{type:blob.type});$('#voiceDialog').close();await attachmentTask(async(options,guard)=>{const payload=await uploadFile(c,file,options);guard();if(S.convs.get(c.id)!==c)throw new Error(t('Conversation unavailable'));$('#cancelTransfer').disabled=true;$('#transferLabel').textContent=t('Sending attachment');await c.sendPayload({...payload,voice:true},guard);});});
  $('#videoPreviewDialog').addEventListener('close',clearVideo);
  const videoFailure=()=>{if(!videoURL)return;clearVideo();$('#videoPreviewDialog').close();report(new Error('Cannot preview this video. Download the original file.'));};
  $('#videoPlayer').onerror=videoFailure;$('#videoPlayer').onloadedmetadata=()=>{const p=$('#videoPlayer');if(!p.videoWidth||!p.videoHeight||p.videoWidth>4096||p.videoHeight>4096)videoFailure();};
  $('#cancelTransfer').onclick=cancelTransfer;$('#imagePreviewDialog').addEventListener('close',clearPreview);$('#previewImage').onerror=()=>{clearPreview();$('#imagePreviewDialog').close();report(new Error('Invalid image'));};
  $('#genBtn').onclick = ()=>{ $('#privInput').value = newPrivateKey(); $('#loginHint').textContent = t('Back up this private key before continuing.'); };
  $('#showKey').onclick = ()=>$('#privInput').type = $('#privInput').type === 'password' ? 'text' : 'password';
  $('#loginForm').onsubmit = run(async()=>{
    const priv = normalizePriv($('#privInput').value),mode = $('#saveMode').value;
    const key = mode === 'memory' ? null : await createVault(priv,mode,$('#localPassword').value);
    removeLegacy(); await login(priv,key);
  });
  $('#unlock').onclick = run(async()=>{ const {priv,key} = await unlockVault($('#localPassword').value); await login(priv,key); });
  $('#forget').onclick = ()=>{ $('#forgetDialog').showModal(); };
  $('#confirmForget').onclick = run(async()=>{ await forgetVault(); $('#forgetDialog').close(); renderVault(); });
  $('#migrate').onclick = ()=>{ $('#privInput').value = legacyKey() || ''; $('#saveMode').value = 'password';renderPasswordField(); toast(t('Set a local password and sign in to replace the old plaintext key')); };
  $('#wallet').onclick = run(async()=>{ const { priv } = await walletLogin(); $('#privInput').value = priv; $('#loginHint').textContent = t('Wallet chat key ready. Choose local protection and sign in.'); });
  $('#logout').onclick = run(logout); $('#copyAddr').onclick = run(async()=>{ await navigator.clipboard.writeText(S.me.address); toast(t('Address copied')); });
  $('#backupKey').onclick = ()=>{ $('#backupDialog').showModal(); $('#privateBackup').textContent = S.priv; };
  $('#backupDialog').addEventListener('close',()=>$('#privateBackup').textContent = '');
  $('#newRoom').onclick = ()=>$('#roomDialog').showModal(); $('#newDM').onclick = ()=>$('#dmDialog').showModal();
  $('#roomForm').onsubmit = run(openRoom);
  $('#dmForm').onsubmit = run(()=>openDM($('#dmAddr').value.trim(),$('#dmOffline').checked));
  $('#sendForm').onsubmit = run(async()=>{ const text = $('#text').value.trim(),c = S.convs.get(S.active); if (!c || !text) return; if (enc.encode(text).length > LIMITS.maxPlain) throw new Error(t('Message too long')); await c.sendPayload({ type:'text',text,replyTo:S.reply });S.reply=null;$('#replyBar').hidden=true;c.draft='';await persist(); $('#text').value = ''; $('#text').focus(); });
  let lastTyped = 0;
  let draftTimer;$('#text').oninput = ()=>{ const c = S.convs.get(S.active);if(c){c.draft=$('#text').value;clearTimeout(draftTimer);draftTimer=setTimeout(()=>persist().catch(report),400);} if (c && c.shareTyping && Date.now()-lastTyped > 3000) { lastTyped = Date.now(); c.sendPayload({ type:'typing' }).catch(()=>{}); } };
  $('#text').onkeydown = e=>{ if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#sendForm').requestSubmit(); } };
  $('#emoji').onclick = ()=>{ $('#text').value += ' 😊'; $('#text').focus(); };
  $('#mention').onclick = ()=>{ $('#membersDialog').showModal(); const c = S.convs.get(S.active); const a = [...c.members.keys()].find(x=>x !== S.me.address); if (a) { $('#text').value += '@'+a+' '; $('#membersDialog').close(); $('#text').focus(); } };
  $('#resumeUpload').onclick=()=>{const c=S.convs.get(S.pendingUpload?.conversationId);if(!c)return report(new Error(t('Conversation unavailable')));activate(c.id);$('#fileInput').click();};
  $('#discardUpload').onclick=run(async()=>{if(transfer)return;S.pendingUpload=null;await persist();renderResumeUpload();});
  $('#attach').onclick = ()=>$('#fileInput').click(); $('#fileInput').onchange = run(async()=>{
   const plan=S.pendingUpload,c=S.convs.get(plan?.conversationId||S.active),file=$('#fileInput').files[0];$('#fileInput').value='';if(!c||!file)return;
   const cleaned=plan?plan.cleaned:$('#cleanImageMetadata').checked&&canPreview({mime:file.type,name:file.name});
   await attachmentTask(async(options,guard)=>{const source=cleaned?await cleanImage(file,options):file;guard();const payload=await uploadParts(c,source,{...options,resume:plan,savePlan:async value=>{guard();S.pendingUpload={...value,conversationId:c.id,cleaned};await persist();guard();renderResumeUpload();}});guard();if(S.convs.get(c.id)!==c)throw new Error(t('Conversation unavailable'));$('#cancelTransfer').disabled=true;$('#transferLabel').textContent=t('Sending attachment');await c.sendPayload(payload,guard);guard();if(S.pendingUpload?.fileId===payload.fileId){S.pendingUpload=null;await persist();}renderResumeUpload();});
  });
  $('#confirmTransferOwner').onclick=run(async()=>{const d=$('#transferOwnerDialog'),c=S.convs.get(d.dataset.conversation);if(!c)throw new Error(t('Conversation unavailable'));await c.changeRole('transfer',d.dataset.address);d.close();});
  $('#retryGroupJoin').onclick=()=>{const c=S.convs.get(S.active);if(c?.kind==='room'){c.connect();render();}};
  $('#groupInviteForm').onsubmit=run(async()=>{const c=S.convs.get(S.active);$('#groupInviteResult').textContent='';const address=toChecksum($('#groupInviteAddress').value.trim());await c.changeAdmission('invite',address);$('#groupInviteAddress').value='';$('#groupInviteResult').textContent=t('Invitation approved');});
  $('#groupApprovalEnabled').onchange=run(async()=>{const c=S.convs.get(S.active),mode=$('#groupApprovalEnabled').value;try{await c.changeAdmission('mode',null,mode);}finally{render();}});
  $('#members').onclick = run(async()=>{$('#groupInviteResult').textContent='';$('#groupInviteAddress').value='';$('#membersDialog').showModal();await S.convs.get(S.active)?.refreshJoinRequests();});
  $('#leave').onclick = run(async()=>{ const c = S.convs.get(S.active); if (!c) return;if(c.kind==='dm'&&S.privacy.mode==='known')await savePrivacy({...S.privacy,allowed:S.privacy.allowed.filter(a=>a!==c.peer)}); if (c.online) await c.control('leave'); c.sock.close();clearInterval(c.flushTimer); S.convs.delete(c.id); S.active = [...S.convs.values()].find(x=>x.archived===S.showArchived)?.id || null; await persist(); render(); });
  $('#safety').onclick = ()=>{ const c = S.convs.get(S.active); if (!c?.peerPub) return toast(t('Waiting for the other person')); $('#safetyCode').textContent = safetyCode(S.me.pubkey,c.peerPub); $('#safetyPeer').textContent = c.peer; $('#safetyDialog').showModal(); };
  $('#nickname').onclick = ()=>{ const c = S.convs.get(S.active); $('#aliasInput').value = S.names[c.peer] || ''; $('#aliasDialog').showModal(); };
  $('#aliasForm').onsubmit = run(async()=>{ const c = S.convs.get(S.active); S.names[c.peer] = $('#aliasInput').value.trim().slice(0,64); await persist(); $('#aliasDialog').close(); render(); });
  $('#resolveName').onclick = run(async()=>{ const c = S.convs.get(S.active); const name = await lookupENS(c.peer); if (!name) throw new Error(t('No verified ENS name on Ethereum mainnet')); S.ens.set(c.peer,name); render(); });
  $('#inviteAgain').onclick = run(()=>invite(S.convs.get(S.active)));
  $('#callMute').onclick=()=>{$('#callMute').textContent=t(calls.toggle('audio')?'Mute microphone':'Unmute microphone');};$('#callCamera').onclick=()=>calls.toggle('video');$('#callReconnect').onclick=run(()=>calls.restart());
  $('#callShare').onclick=run(async()=>{const media=calls.media;if(!media)return;try{if(media.display)await media.stopSharing();else await media.share();}catch(error){if(error.name==='NotAllowedError'||error.name==='AbortError')return;throw error;}});
  $('#callDevices').onclick=run(chooseCallDevices);
  $('#callSpeakerOutput').onchange=run(e=>$('#remoteVideo').setSinkId(e.target.value));
  $('#callMicInput').onchange=run(e=>calls.media?.select('audio',e.target.value));$('#callCameraInput').onchange=run(e=>calls.media?.select('video',e.target.value));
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
  $('#cancelReply').onclick=()=>{S.reply=null;$('#replyBar').hidden=true;};
  $('#messageSearch').oninput=()=>{const c=S.convs.get(S.active);if(c)c.pageBefore=null;render();};
  $('#conversationSettings').onclick=()=>{const c=S.convs.get(S.active);if(!c)return;for(const [id,key]of [['archiveConversation','archived'],['pinConversation','pinned'],['muteConversation','muted'],['shareTyping','shareTyping'],['shareReceipts','shareReceipts']])$('#'+id).checked=c[key];$('#conversationSettingsDialog').showModal();};
  $('#conversationSettingsForm').onsubmit=run(async()=>{const c=S.convs.get(S.active);if(!c)return;const previousArchive=c.archived;for(const [id,key]of [['archiveConversation','archived'],['pinConversation','pinned'],['muteConversation','muted'],['shareTyping','shareTyping'],['shareReceipts','shareReceipts']])c[key]=$('#'+id).checked;await persist();$('#conversationSettingsDialog').close();if(c.archived!==previousArchive)conversationView(previousArchive);render();});
  $('#historySettings').onclick=()=>{const c=S.convs.get(S.active);if(!c)return;$('#keepHistory').checked=c.history;$('#historyDays').value=String(c.retention);$('#historyDialog').showModal();};
  $('#historyForm').onsubmit=run(async()=>{const c=S.convs.get(S.active);if(!S.vault)throw new Error(t('Save a local vault first'));c.history=$('#keepHistory').checked;c.retention=Number($('#historyDays').value);await persist();$('#historyDialog').close();render();});
  $('#clearHistory').onclick=run(async()=>{const c=S.convs.get(S.active);c.msgs=c.msgs.filter(m=>c.outbox.has(m.id));c.messageChanges.clear();await persist();$('#historyDialog').close();render();});
  $('#publicProfile').onclick=run(async()=>{const {profile}=await S.inbox.request('profile_get');S.profile=profile;$('#profileVisible').checked=!!profile;$('#profileUsername').value=profile?.username||'';$('#profileName').value=profile?.displayName||'';$('#profileDialog').showModal();});
  $('#profileForm').onsubmit=run(async()=>{const ts=Date.now(),profile={address:S.me.address,public:$('#profileVisible').checked,username:$('#profileUsername').value.trim().toLowerCase().replace(/^@/,''),displayName:$('#profileName').value.trim(),ts,expires:ts+90*86400000};const token=await human('profile');const {profile:saved}=await S.inbox.request('profile',{profile,sig:signPersonal(profileMessage(location.host,profile),S.priv),token});S.profile=saved;$('#profileDialog').close();toast(t(saved?'Public profile saved':'Username search disabled'));});
  $('#lookupUsername').onclick=run(async()=>{const box=$('#usernameResult');box.replaceChildren();const p=await lookupPublicProfile($('#dmAddr').value);box.append(el('strong','',p.displayName||p.username),el('code','address',p.address));const add=el('button','secondary',t('Add and invite'));add.type='button';add.onclick=run(async()=>{S.names[p.address]=p.displayName||'@'+p.username;await persist();await openDM(p.address,$('#dmOffline').checked);box.replaceChildren();});box.append(add);});
  $('#aiSettings').onclick=()=>{const select=$('#aiConversations');select.replaceChildren();for(const c of S.convs.values()){const option=el('option','',c.kind==='dm'?nameOf(c.peer):c.title);option.value=c.id;option.selected=c.id===S.active;select.append(option);}$('#aiAudit').textContent=agentSDK.audit.map(e=>new Date(e.at).toLocaleTimeString()+' '+e.method+' '+e.result).join('\n');$('#aiStatus').textContent=t(aiConnection.ws?.readyState===1?'AI connected':'AI disconnected');$('#aiDialog').showModal();};
  $('#aiForm').onsubmit=run(async()=>{const scopes=['conversations:read'];if($('#aiRead').checked)scopes.push('messages:read','events:read');if($('#aiDraft').checked)scopes.push('drafts:write');if($('#aiSend').checked)scopes.push('messages:send');agentSDK.authorize({conversationIds:[...$('#aiConversations').selectedOptions].map(o=>o.value),scopes,duration:Number($('#aiDuration').value)});try{aiConnection.connect({port:Number($('#aiPort').value),token:$('#aiPairCode').value.trim()});$('#aiPairCode').value='';}catch(error){agentSDK.revoke();throw error;}});
  $('#aiRevoke').onclick=()=>{aiConnection.disconnect();$('#aiAudit').textContent='';};
  $('#privacySettings').onclick=run(async()=>{if(!await S.privacyReady)throw new Error(t('Disconnected'));showPrivacy();$('#blockAddress').value=S.convs.get(S.active)?.peer||'';$('#privacyDialog').showModal();});
  $('#privacyForm').onsubmit=run(async()=>{const mode=$('#inviteMode').value,allowed=mode==='known'?[...new Set([...S.convs.values()].filter(c=>c.kind==='dm').map(c=>c.peer))]:S.privacy.allowed;await savePrivacy({...S.privacy,mode,allowed});$('#privacyDialog').close();});
  $('#blockPerson').onclick=run(async()=>{const value=$('#blockAddress').value.trim();if(!isAddress(value))throw new Error(t('Invalid chat address'));const address=toChecksum(value);if(address===S.me.address)throw new Error(t('Choose another identity'));await savePrivacy({...S.privacy,blocked:[...new Set([...S.privacy.blocked,address])]});$('#blockAddress').value='';showPrivacy();});
  $('#autoLockMinutes').onchange=run(async()=>{const minutes=Number($('#autoLockMinutes').value);if(minutes&&!S.vault){$('#autoLockMinutes').value=String(S.autoLockMinutes);throw new Error(t('Save a local vault first'));}if(!LOCK_MINUTES.includes(minutes))return;S.autoLockMinutes=minutes;await persist();idleLock.configure(minutes);});
  for(const event of ['pointerdown','keydown','touchstart'])window.addEventListener(event,e=>{if(S.me&&!S.locking){if(idleLock.check()){e.preventDefault();e.stopImmediatePropagation();return;}idleLock.activity();}else if(S.locking){e.preventDefault();e.stopImmediatePropagation();}},{capture:true,passive:false});
  $('#activeConversations').onclick=()=>conversationView(false);$('#archivedConversations').onclick=()=>conversationView(true);
  $('#settings').onclick = ()=>$('#settingsDialog').showModal(); $('#search').oninput = render;
  $('#theme').onchange = ()=>{ document.documentElement.dataset.theme = $('#theme').value; localStorage.setItem('keychat.theme',$('#theme').value); };
  $('#language').onchange = ()=>{ setLanguage($('#language').value); localize(); renderVault(); render(); };
  $('#back').onclick = ()=>document.body.classList.remove('chatting');
  for (const button of document.querySelectorAll('[data-close]')) button.onclick = ()=>button.closest('dialog').close();
  window.addEventListener('offline',()=>{for(const c of S.convs.values()){c.online=false;c.sock?.close();}S.inbox?.close();render();});
  window.addEventListener('online',()=>{if(!S.me||S.locking||S.storageFault)return;connectInbox();for(const c of S.convs.values())if(!c.online)c.connect();});
  document.addEventListener('visibilitychange',()=>{idleLock.check(); if (!document.hidden) document.title = 'KeyChat'; });
}
async function init() {
  const r = await fetch('/api/v2/config'); S.config = await r.json();
  if (!r.ok || S.config.version !== 2) throw new Error('KeyChat v2 backend unavailable');
  $('#aiSettings').hidden=S.config.features?.aiBridge===false;$('#publicProfile').hidden=S.config.features?.directory===false;document.querySelector('.version').textContent='v'+S.config.release;
  const theme = localStorage.getItem('keychat.theme') || 'wechat'; document.documentElement.dataset.theme = theme; $('#theme').value = theme;
  setLanguage(localStorage.getItem('keychat.language') || navigator.language); localize(); bind(); renderVault();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(report);
  if(location.hash.startsWith('#contact=')){try{pendingContact=contactAddress(location.href,location.origin);}catch(error){report(error);}history.replaceState(null,'',location.pathname+location.search);}
  $('#login').hidden = false;
}
init().catch(report);
