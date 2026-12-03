import {encodeAdmissionHistory,decodeAdmissionHistory} from './shared/admission-codec.js';
import {initialAdmission,admitted,managesGroup,admissionMessage,applyAdmissionChange} from './shared/group-admission.js';
import {initialRoles,roleMessage,applyRoleChange,canRemoveMember} from './shared/group-roles.js';
import {defaultInvitePolicy,normalizeInvitePolicy,permitsInvite} from './shared/invite-policy.js';
import { recoverPersonal, isAddress, toChecksum } from './shared/eth.js';
import { loginMessage, helloMessage, packetMessage, inviteMessage, canonical, fresh, idOK, sidOK, validPacket, LIMITS } from './shared/protocol.js';
import { sha256 } from '@noble/hashes/sha256';
import { hex } from './shared/eth.js';
import { json, token, turnstile, sendPush, validPushEndpoint, iceServers, FileObject } from './server-services.js';
export { FileObject };
const hash = text => hex(sha256(new TextEncoder().encode(text)));
const fileStub = (env,id) => env.FILES.get(env.FILES.idFromName(id));
function internal(request, channel, action) { const u = new URL(request.url); u.searchParams.set('channel',channel); u.searchParams.set('action',action); return new Request(u,request); }
export default {
  async fetch(request,env) {
    const u = new URL(request.url), p = u.pathname.split('/').filter(Boolean);
    if (p[0] !== 'api') return env.ASSETS.fetch(request);
    if (p[1] !== 'v2') return json({ error:'Please reload: KeyChat v2 required' },426);
    const origin = request.headers.get('Origin');
    if (origin && origin !== u.origin) return json({ error:'Origin rejected' },403);
    if (p[2] === 'config') return json({ version:2,release:env.RELEASE||'2.3.8',deployment:env.VERSION_INFO?.id||'local',environment:env.ENVIRONMENT||'development',features:{calls:env.CALLS_ENABLED!=='false',directory:env.DIRECTORY_ENABLED!=='false',aiBridge:env.AI_BRIDGE_ENABLED!=='false'}, turnstile:env.TURNSTILE_SITE_KEY || '', local:env.LOCAL_DEV === 'true' && ['localhost','127.0.0.1'].includes(u.hostname), pushKey:env.VAPID_PUBLIC_KEY || '', files:!!env.FILES_BUCKET&&env.FILES_ENABLED!=='false', turn:!!env.TURN_KEY_ID&&!!env.TURN_KEY_API_TOKEN });
    try {
      if(p[2]==='file'&&idOK(p[3])&&p.length===5&&['status','complete'].includes(p[4])&&request.method===(p[4]==='status'?'GET':'POST'))return fileStub(env,p[3]).fetch(internal(request,'',p[4]));
      if(p[2]==='file'&&idOK(p[3])&&p.length===6&&p[4]==='parts'&&/^[0-9]{1,2}$/.test(p[5])&&['PUT','GET'].includes(request.method)){const r=internal(request,'',request.method==='PUT'?'part-upload':'part-download'),url=new URL(r.url);url.searchParams.set('index',p[5]);return fileStub(env,p[3]).fetch(new Request(url,r));}
      if (p[2] === 'file' && idOK(p[3]) && p.length === 4 && ['PUT','GET'].includes(request.method)) return fileStub(env,p[3]).fetch(internal(request,'',request.method === 'PUT' ? 'upload' : 'download'));
      if (!['room','inbox'].includes(p[2]) || p.length !== 5 || !['ws','ping'].includes(p[4])) return json({ error:'Not found' },404);
      if (p[2] === 'room' ? !idOK(p[3]) || p[4] !== 'ws' : !isAddress(p[3])) return json({ error:'Invalid channel' },400);
      const ip = request.headers.get('CF-Connecting-IP') || 'local';
      const rate = env.GATE.get(env.GATE.idFromName(hash(ip).slice(0,2)));
      const allowed = await rate.fetch(new Request('https://internal/check?key='+hash(ip)));
      if (!allowed.ok) return json({ error:'Rate limited' },429);
      if (p[2] === 'room' || p[4] === 'ping') {
        const action = p[4] === 'ping' ? 'invite' : 'room';
        if (!await turnstile(request,env,request.headers.get('X-Turnstile-Token') || u.searchParams.get('token'),action)) return json({ error:'Verification required' },403);
      }
      const channel = p[2]+':'+(p[2] === 'room' ? p[3] : toChecksum(p[3]));
      return env.ROOMS.get(env.ROOMS.idFromName('v2:'+channel.toLowerCase())).fetch(internal(request,channel,p[4]));
    } catch { return json({ error:'Service unavailable' },503); }
  }
};
// Bounded per-IP admission limit, durable across isolate restarts. No IP stored.
export class Gate {
  constructor(state) { this.state = state; }
  async fetch(req) {
    const params = new URL(req.url).searchParams, key = params.get('key'), now = Date.now();
    const quota = params.get('quota'), windowMs = ['file','ice','profile','lookup'].includes(quota) ? 3600000 : 60000, limit = quota === 'file' ? 20 : quota === 'ice' ? 12 : quota === 'profile' ? 10 : quota === 'lookup' ? 120 : 30;
    const ok = await this.state.storage.transaction(async tx => {
      const v = await tx.get(key) || { at:now, n:0 };
      if (now-v.at >= windowMs) { v.at = now; v.n = 0; }
      if (v.n >= limit) return false;
      v.n++; v.expires = v.at+windowMs; await tx.put(key,v); return true;
    });
    if (!await this.state.storage.getAlarm()) await this.state.storage.setAlarm(now+60000);
    return json({ ok },ok ? 200 : 429);
  }
  async alarm() {
    const all = await this.state.storage.list(); let next = Infinity;
    for (const [k,v] of all) { if ((v.expires || v.at+60000) <= Date.now()) await this.state.storage.delete(k); else next = Math.min(next,v.expires || v.at+60000); }
    if (next < Infinity) await this.state.storage.setAlarm(next);
  }
}
export class Channel {
  constructor(state,env) { this.state = state; this.env = env; this.tail = Promise.resolve(); }
  serial(fn) { const p = this.tail.then(fn); this.tail = p.catch(()=>{}); return p; }
  fetch(request) { return this.serial(()=>this.handleFetch(request)); }
  async handleFetch(request) {
    const u = new URL(request.url), channel = u.searchParams.get('channel');
    if (u.searchParams.get('action') === 'ping') return this.ping(request,channel);
    if (request.headers.get('Upgrade') !== 'websocket') return json({ error:'WebSocket required' },400);
    if (this.state.getWebSockets().length >= LIMITS.maxSockets+4) return json({ error:'Channel full' },429);
    const pair = new WebSocketPair(), ws = pair[1], nonce = token();
    this.state.acceptWebSocket(ws);
    ws.serializeAttachment({ channel, host:u.host, nonce, since:Date.now(), address:null, tokens:LIMITS.burst, at:Date.now() });
    await this.schedule(Date.now()+30000);
    ws.send(JSON.stringify({ t:'challenge', v:2, nonce, channel, host:u.host }));
    return new Response(null,{ status:101, webSocket:pair[0] });
  }
  webSocketMessage(ws,raw) { return this.serial(async()=>{
    try { await this.message(ws,raw); } catch { this.send(ws,{ t:'error', error:'Invalid request' }); }
  }); }
  async message(ws,raw) {
    let m = ws.deserializeAttachment(); if (!m) return;
    if (typeof raw !== 'string' || raw.length > LIMITS.maxFrame) return this.fail(ws,'Frame too large');
    const d = JSON.parse(raw);
    if (!m.address) return this.auth(ws,m,d);
    if (!this.allow(ws,m)) return this.send(ws,{ t:'error', error:'Rate limited' });
    if (d.t === 'service') return this.service(ws,m,d);
    if (d.t === 'ack' && sidOK(d.id)) { await this.ack(m,d.id); return; }
    if (!m.channel.startsWith('room:') || !validPacket(d) || !fresh(d.ts) || d.from !== m.address || d.sid !== m.hello.session) return this.send(ws,{ t:'error', error:'Invalid or expired packet' });
    if (recoverPersonal(packetMessage(m.host,m.channel.slice(5),d),d.sig).address !== m.address) return this.fail(ws,'Bad signature');
    if (d.to && !isAddress(d.to)) return;
    const config = await this.state.storage.get('config');
    if (!config || config.banned.includes(m.address)) return this.fail(ws,'Removed from room');
    if (d.kind === 'group' && d.header.revision !== config.revision) return this.send(ws,{t:'error',error:'Membership changed',id:d.id,revision:config.revision});
    const replay = 'replay:'+hash(packetMessage(m.host,m.channel.slice(5),d));
    const idKey = 'id:'+d.id;
    const accepted = await this.state.storage.get(idKey);
    if (await this.state.storage.get(replay) || accepted) return this.send(ws,{ t:'error', error:'Replay rejected', id:d.id, accepted:!!accepted?.accepted && accepted.hash === replay && accepted.from === m.address && accepted.sid === m.hello.session });
    const expires = d.ts + LIMITS.maxSkewMs;
    if (d.kind === 'control') {
      const { action, target } = d.header;
      if (action === 'kick' && isAddress(target) && canRemoveMember(config.roles||initialRoles(config.owner),m.address,toChecksum(target))) {
        await this.state.storage.put({[replay]:expires,[idKey]:{expires:Date.now()+LIMITS.ttl}});await this.schedule(expires);
        config.banned.push(toChecksum(target)); config.banned = [...new Set(config.banned)];
        if (config.banned.length > 128) return this.send(ws,{ t:'error', error:'Ban limit reached' });
        await this.state.storage.put('config',config);
        this.broadcast(d); await this.removeMember(toChecksum(target),'kicked');
      } else if (action === 'leave') { await this.state.storage.put({[replay]:expires,[idKey]:{expires:Date.now()+LIMITS.ttl}});await this.schedule(expires); this.broadcast(d); await this.removeMember(m.address,'left'); }
      return;
    }
    if (config.kind === 'dm' && d.kind !== 'dm' || config.kind === 'room' && !['key','group'].includes(d.kind)) return;
    const members = await this.members();
    if (d.to && !members.some(v=>v.address === d.to)) return;
    const recipients = members.filter(x=>x.address !== m.address && (!d.to || x.address === d.to)).map(x=>({ address:x.address, session:x.hello.session }));
    const committed = await this.state.storage.transaction(async tx=>{
      if (config.offline && recipients.length) {
        const entries = await tx.list({prefix:'msg:'});
        if(entries.size >= LIMITS.maxHistory) return false;
        const seq=(await tx.get('seq') || 0)+1;
        await tx.put('seq',seq);
        await tx.put('msg:'+String(seq).padStart(12,'0'),{packet:d,recipients,expires:Date.now()+LIMITS.ttl});
      }
      await tx.put({[replay]:expires,[idKey]:{expires:Date.now()+LIMITS.ttl,accepted:true,hash:replay,from:m.address,sid:m.hello.session}});
      return true;
    });
    if(!committed) return this.send(ws,{t:'error',error:'Offline queue full',id:d.id});
    await this.schedule(Math.min(expires,Date.now()+LIMITS.ttl));
    this.broadcast(d,d.to); this.send(ws,{ t:'sent', id:d.id });
  }
  async auth(ws,m,d) {
    if (Date.now()-m.since > 30000 || d.t !== 'auth' || !isAddress(d.address) || typeof d.sig !== 'string') return this.fail(ws,'Authentication expired');
    const h = d.hello;
    if (!h || !sidOK(h.session) || !/^(02|03)[0-9a-f]{64}$/.test(h.epk) || typeof h.offline !== 'boolean' || !['room','dm','inbox'].includes(h.kind)) return this.fail(ws,'Invalid session');
    const who = recoverPersonal(loginMessage(m.host,m.channel,m.nonce,h),d.sig);
    if (who.address !== toChecksum(d.address) || recoverPersonal(helloMessage(m.host,m.channel,h),d.helloSig).address !== who.address) return this.fail(ws,'Bad signature');
    if (m.channel.startsWith('inbox:')) {
      if (h.kind !== 'inbox' || who.address !== m.channel.slice(6)) return this.fail(ws,'Not your inbox');
    } else {
      if(h.approval!==undefined&&typeof h.approval!=='boolean')return this.fail(ws,'Invalid room policy');
      if (h.kind === 'inbox' || !Number.isInteger(h.maxMembers) || h.maxMembers < 2 || h.maxMembers > LIMITS.maxSockets) return this.fail(ws,'Invalid room policy');
      if (h.kind === 'dm') {
        if (!Array.isArray(h.peers) || h.peers.length !== 2 || !h.peers.every(isAddress) || !h.peers.includes(who.address) || h.peers[0] === h.peers[1]) return this.fail(ws,'Invalid DM participants');
        const expected = hash('keychat-v2/dm/'+h.peers.map(x=>x.toLowerCase()).sort().join('/'));
        if (expected !== m.channel.slice(5)) return this.fail(ws,'Wrong DM room');
      }
      let config = await this.state.storage.get('config');
      if (!config) { config = { kind:h.kind, offline:h.offline, maxMembers:h.kind === 'dm' ? 2 : h.maxMembers, peers:h.kind === 'dm' ? h.peers.slice().sort() : [], owner:who.address, banned:[], revision:0, ...(h.kind==='room'?{admission:initialAdmission(who.address,h.approval?'approval':'open'),admissionHistory:{mode:h.approval?'approval':'open',changes:[]}}:{}) }; await this.state.storage.put('config',config); }
      if (config.kind !== h.kind || config.offline !== h.offline || config.banned.includes(who.address) || config.kind === 'dm' && !config.peers.includes(who.address)) return this.fail(ws,'Room policy mismatch or banned identity');
      if(config.kind==='room'&&!admitted(config.admission||initialAdmission(config.roleHistory?.genesis||config.owner),config.roles||initialRoles(config.owner),who.address)){
        if(config.admission?.mode==='invite')return this.fail(ws,'This group requires an invitation');
        const now=Date.now(),denied=await this.state.storage.get('join-denied:'+who.address);
        if(denied?.expires>now)return this.fail(ws,'Join request declined; try again later');
        const pending=await this.state.storage.list({prefix:'join-request:'}),existing=pending.get('join-request:'+who.address);
        if(!existing||existing.expires<=now){
          if([...pending.values()].filter(v=>v.expires>now).length>=32)return this.fail(ws,'Group request queue full');
          await this.state.storage.put('join-request:'+who.address,{address:who.address,ts:now,expires:now+LIMITS.ttl});await this.schedule(now+LIMITS.ttl);
          this.notifyManagers(config);
        }
        return this.fail(ws,'Waiting for group approval');
      }
      const old = await this.members();
      if (!old.some(x=>x.address === who.address) && old.length >= config.maxMembers) return this.fail(ws,'Room full');
      if (old.find(x=>x.address === who.address)?.hello.session !== h.session) { config.revision = (config.revision || 0)+1; await this.state.storage.put('config',config); }
    }
    // One active device per identity/room; prevents ratchet-state forks.
    for (const s of this.state.getWebSockets()) if (s !== ws && s.deserializeAttachment()?.address === who.address) this.fail(s,'Identity opened in another tab');
    m = { ...m, ...who, nonce:null, hello:h, helloSig:d.helloSig };
    ws.serializeAttachment(m);
    const config = await this.state.storage.get('config');
    if (config?.offline) { await this.state.storage.put('member:'+who.address,{ address:who.address, pubkey:who.pubkey, hello:h, helloSig:d.helloSig, expires:Date.now()+LIMITS.ttl }); await this.schedule(Date.now()+LIMITS.ttl); }
    this.send(ws,{ t:'ready', v:2, you:who.address, config:config || null, members:await this.members() });
    this.broadcast({ t:'join', revision:config?.revision, member:{ address:who.address, pubkey:who.pubkey, hello:h, helloSig:d.helloSig } },null,ws);
    if (config?.offline) {
      for (const [key,entry] of await this.state.storage.list({ prefix:'msg:' })) {
        if (entry.expires <= Date.now()) { await this.state.storage.delete(key); continue; }
        if (entry.recipients.some(x=>x.address === who.address && x.session === h.session)) this.send(ws,{ t:'history', receivedAt:entry.packet.ts, expires:entry.expires, packet:entry.packet });
      }
    }
    if (h.kind === 'inbox') for (const [key,entry] of await this.state.storage.list({ prefix:'invite:' })) { if (entry.expires > Date.now()&&permitsInvite(await this.state.storage.get('invite-policy'),entry.body.from)) this.send(ws,{ t:'invite', ...entry.body, history:true }); await this.state.storage.delete(key); }
  }
  notifyManagers(config){
    const roles=config.roles||initialRoles(config.owner);
    for(const ws of this.state.getWebSockets()){const address=ws.deserializeAttachment()?.address;if(address&&managesGroup(roles,address))this.send(ws,{t:'group-requests'});}
  }
  async members() {
    const map = new Map();
    for (const [,m] of await this.state.storage.list({ prefix:'member:' })) if (m.expires > Date.now()) map.set(m.address,{ ...m, online:false });
    for (const ws of this.state.getWebSockets()) { const m = ws.deserializeAttachment(); if (m?.address) map.set(m.address,{ address:m.address, pubkey:m.pubkey, hello:m.hello, helloSig:m.helloSig, online:true }); }
    return [...map.values()];
  }
  async ack(m,id) {
    for (const [key,e] of await this.state.storage.list({ prefix:'msg:' })) if (e.packet.id === id) {
      e.recipients = e.recipients.filter(x=>x.address !== m.address || x.session !== m.hello.session);
      if (e.recipients.length) await this.state.storage.put(key,e); else await this.state.storage.delete(key);
    }
  }
  async service(ws,m,d) {
    if (!sidOK(d.id)) return;
    try {
      let result;
      if (['ice','file','profile','lookup'].includes(d.op)) {
        const key = hash('service/'+m.address+'/'+d.op), gate = this.env.GATE.get(this.env.GATE.idFromName(key.slice(0,2)));
        const allowed = await gate.fetch(new Request('https://internal/check?key='+key+'&quota='+d.op));
        if (!allowed.ok) throw new Error('Service quota exceeded; try again later');
      }
      if(['group_admission_get','group_admission'].includes(d.op)&&m.channel.startsWith('room:')){
        const config=await this.state.storage.get('config');
        if(config?.kind!=='room'||config.banned.includes(m.address))throw new Error('Group unavailable');
        const roles=config.roles||initialRoles(config.owner),state=config.admission||initialAdmission(config.roleHistory?.genesis||config.owner);
        if(!managesGroup(roles,m.address))throw new Error('Group manager permission required');
        if(d.op==='group_admission'){
          const change=d.change;
          if(!change||!fresh(change.ts)||recoverPersonal(admissionMessage(m.host,m.channel.slice(5),change),d.sig).address!==m.address)throw new Error('Invalid approval signature');
          const next=applyAdmissionChange(state,roles,m.address,change);
          if(change.action==='mode'){
            if(change.mode!=='open'&&(await this.members()).some(member=>!next.approved.includes(member.address)&&!managesGroup(roles,member.address)))throw new Error('Membership changed; refresh and retry');
          }else if(change.action==='revoke'){
            if((await this.members()).some(member=>member.address===change.target))throw new Error('Identity is a member; use member removal');
          }else if(change.action==='invite'){
            if(config.banned.includes(change.target))throw new Error('Room policy mismatch or banned identity');
          }else{
            const pending=await this.state.storage.get('join-request:'+change.target);
            if(!pending||pending.expires<=Date.now()||config.banned.includes(change.target))throw new Error('Join request expired or unavailable');
          }
          const history=decodeAdmissionHistory(config.admissionHistory||{mode:'open',changes:[]});history.changes.push({change,sig:d.sig});config.admissionHistory=encodeAdmissionHistory(history);config.admission=next;
          await this.state.storage.transaction(async tx=>{
            await tx.put('config',config);
            if(change.action==='mode'&&change.mode!=='approval'){for(const [key]of await tx.list({prefix:'join-request:'}))await tx.delete(key);}
            else if(change.action!=='mode'){
              await tx.delete('join-request:'+change.target);
              if(change.action==='reject')await tx.put('join-denied:'+change.target,{expires:Date.now()+600000});
            }
          });
          if(change.action==='reject')await this.schedule(Date.now()+600000);
          this.broadcast({t:'group-admission',admissionHistory:config.admissionHistory});this.notifyManagers(config);
        }
        result={pending:[...(await this.state.storage.list({prefix:'join-request:'})).values()].filter(v=>v.expires>Date.now())};
      }else if(d.op==='group_roles'&&m.channel.startsWith('room:')){
        const config=await this.state.storage.get('config');
        if(config?.kind!=='room'||config.banned.includes(m.address))throw new Error('Group unavailable');
        const roles=config.roles||initialRoles(config.owner),change=d.change;
        if(!change||!fresh(change.ts)||recoverPersonal(roleMessage(m.host,m.channel.slice(5),change),d.sig).address!==m.address)throw new Error('Invalid role signature');
        const next=applyRoleChange(roles,m.address,change);
        const members=await this.members();
        if(change.action!=='revoke'&&!members.some(member=>member.address===change.target))throw new Error('Choose a current group member');
        if(config.banned.includes(change.target))throw new Error('Removed from room');
        const roleHistory=config.roleHistory||{genesis:config.owner,changes:[]};
        roleHistory.changes.push({change,sig:d.sig});
        config.roleHistory=roleHistory;config.roles=next;config.owner=next.owner;
        await this.state.storage.put('config',config);
        this.broadcast({t:'group-roles',roleHistory});result={roleHistory};
      } else if (['privacy_get','privacy_set'].includes(d.op) && m.channel==='inbox:'+m.address) {
        if(d.op==='privacy_set'){
          const policy=normalizeInvitePolicy(d.policy);
          await this.state.storage.transaction(async tx=>{await tx.put('invite-policy',policy);for(const [key,entry]of await tx.list({prefix:'invite:'}))if(!permitsInvite(policy,entry.body.from))await tx.delete(key);});
          result={policy};
        }else result={policy:await this.state.storage.get('invite-policy')||defaultInvitePolicy()};
      } else if (['profile','profile_get','lookup'].includes(d.op) && m.channel.startsWith('inbox:')) {
        if (this.env.DIRECTORY_ENABLED==='false')throw new Error('Directory temporarily unavailable');
        if (!this.env.DIRECTORY) throw new Error('Directory unavailable');
        if (d.op === 'profile' && !await turnstile(new Request('https://'+m.host),this.env,d.token,'profile')) throw new Error('Verification required');
        const r=await this.env.DIRECTORY.get(this.env.DIRECTORY.idFromName('public-v1')).fetch(new Request('https://internal/',{method:'POST',body:JSON.stringify({op:d.op==='profile'?'set':d.op==='profile_get'?'get':'lookup',address:m.address,host:m.host,profile:d.profile,sig:d.sig,username:d.username})}));
        result=await r.json();if(!r.ok)throw new Error(result.error);
      } else if (d.op === 'ice' && m.channel.startsWith('room:')) {if(this.env.CALLS_ENABLED==='false')throw new Error('Calls temporarily unavailable');result = await iceServers(this.env);}
      else if (d.op === 'file' && m.channel.startsWith('room:')) {
        if(this.env.FILES_ENABLED==='false')throw new Error('Uploads temporarily unavailable');if(d.parts!==undefined&&(!Number.isInteger(d.parts)||d.parts<1||d.parts>10))throw new Error('Invalid part count');
        const id = token(); const r = await fileStub(this.env,id).fetch(new Request('https://internal/?action=prepare&id='+id+(d.parts===undefined?'':'&parts='+encodeURIComponent(d.parts))));
        result = await r.json(); if (!r.ok) throw new Error(result.error);
      } else if (d.op === 'push' && m.channel.startsWith('inbox:')) {
        if (!validPushEndpoint(d.endpoint) || !this.env.VAPID_PUBLIC_KEY || !this.env.VAPID_PRIVATE_JWK) throw new Error('Push unavailable');
        await this.state.storage.put('push',{ endpoint:d.endpoint, expires:Date.now()+30*LIMITS.ttl }); await this.schedule(Date.now()+30*LIMITS.ttl); result = { ok:true };
      } else if (d.op === 'unpush' && m.channel.startsWith('inbox:')) { await this.state.storage.delete('push'); result = { ok:true }; }
      else throw new Error('Unknown operation');
      this.send(ws,{ t:'service', id:d.id, result });
    } catch (e) { this.send(ws,{ t:'service', id:d.id, error:e.message }); }
  }
  async ping(request,channel) {
    if (request.method !== 'POST') return json({ error:'Method not allowed' },405);
    const raw = await request.text(); if (raw.length > 4096) return json({ error:'Too large' },413);
    const { sig,...body } = JSON.parse(raw), { from,to,ts,id } = body;
    if (!isAddress(from) || !isAddress(to) || !sidOK(id) || !fresh(ts) || to !== channel.slice(6)) return json({ error:'Invalid invitation' },400);
    if (recoverPersonal(inviteMessage(new URL(request.url).host,body),sig).address !== from) return json({ error:'Bad signature' },401);
    const key = 'replay:invite:'+hash(canonical(body)); if (await this.state.storage.get(key)) return json({ error:'Replay' },409);
    const last = await this.state.storage.get('ping:'+from) || 0; if (Date.now()-last < 10000) return json({ error:'Rate limited' },429);
    await this.state.storage.put({ [key]:ts+LIMITS.maxSkewMs, ['ping:'+from]:Date.now() }); await this.schedule(ts+LIMITS.maxSkewMs);
    if(!permitsInvite(await this.state.storage.get('invite-policy'),from))return json({delivered:false,pushed:false});
    let delivered = false;
    for (const ws of this.state.getWebSockets()) if (ws.deserializeAttachment()?.address === to) { this.send(ws,{ t:'invite',...body,sig }); delivered = true; }
    let pushed = false; const sub = await this.state.storage.get('push');
    if (!delivered && sub?.expires > Date.now()) {
      const pending = await this.state.storage.list({ prefix:'invite:' });
      if (pending.size < 50) { await this.state.storage.put('invite:'+id,{ body:{ ...body,sig },expires:Date.now()+LIMITS.ttl }); await this.schedule(Date.now()+LIMITS.ttl); }
      try { const r = await sendPush(sub.endpoint,this.env); pushed = r.ok; if ([404,410].includes(r.status)) await this.state.storage.delete('push'); } catch { /* Invite remains available on reconnect. */ }
    }
    return json({ delivered,pushed });
  }
  allow(ws,m) { const now = Date.now(); m.tokens = Math.min(LIMITS.burst,m.tokens+(now-m.at)/1000*LIMITS.perSecond); m.at = now; const ok = m.tokens >= 1; if (ok) m.tokens--; ws.serializeAttachment(m); return ok; }
  send(ws,obj) { try { ws.send(JSON.stringify(obj)); } catch {} }
  broadcast(obj,to = null,except = null) { for (const ws of this.state.getWebSockets()) { const m = ws.deserializeAttachment(); if (ws !== except && m?.address && (!to || m.address === to)) this.send(ws,obj); } }
  fail(ws,error) { this.send(ws,{ t:'error', error, fatal:true }); try { ws.close(1008,error.slice(0,100)); } catch {} }
  async removeMember(address,reason) {
    await this.state.storage.delete('member:'+address);
    for (const ws of this.state.getWebSockets()) if (ws.deserializeAttachment()?.address === address) { ws.serializeAttachment({}); this.fail(ws,reason); }
    const config = await this.state.storage.get('config'); if (config) { config.revision = (config.revision || 0)+1; await this.state.storage.put('config',config); }
    this.broadcast({ t:'leave', address, reason, revision:config?.revision });
  }
  webSocketClose(ws) { return this.serial(()=>this.left(ws)); }
  webSocketError(ws) { return this.serial(()=>this.left(ws)); }
  async left(ws) {
    const m = ws.deserializeAttachment(); ws.serializeAttachment({}); try { ws.close(1000,'Disconnected'); } catch {}
    if (!m?.address) return;
    if (this.state.getWebSockets().some(s=>s !== ws && s.deserializeAttachment()?.address === m.address)) return;
    const config = await this.state.storage.get('config');
    if (config && !config.offline) { config.revision = (config.revision || 0)+1; await this.state.storage.put('config',config); }
    this.broadcast({ t:config?.offline ? 'presence' : 'leave', address:m.address, online:false, revision:config?.revision });
  }
  async schedule(when) { const old = await this.state.storage.getAlarm(); if (old === null || old > when) await this.state.storage.setAlarm(Math.max(Date.now()+1,when)); }
  alarm() { return this.serial(async()=>{
    const now = Date.now(); let next = Infinity;
    for (const [key,v] of await this.state.storage.list()) {
      let expires = key.startsWith('replay:') || key.startsWith('id:') ? (typeof v === 'number' ? v : v.expires) : key.startsWith('ping:') ? v+LIMITS.maxSkewMs : v?.expires;
      if (!expires) continue;
      if (expires <= now) {
        if (key.startsWith('member:') && this.state.getWebSockets().some(s=>s.deserializeAttachment()?.address === v.address)) { v.expires = now+LIMITS.ttl; await this.state.storage.put(key,v); next = Math.min(next,v.expires); continue; }
        await this.state.storage.delete(key); if (key.startsWith('member:')) { const config = await this.state.storage.get('config'); if (config) { config.revision = (config.revision || 0)+1; await this.state.storage.put('config',config); } this.broadcast({ t:'leave', address:v.address, reason:'expired',revision:config?.revision }); }
      } else next = Math.min(next,expires);
    }
    for (const ws of this.state.getWebSockets()) { const m = ws.deserializeAttachment(); if (m?.nonce) { if (m.since+30000 <= now) this.fail(ws,'Authentication timeout'); else next = Math.min(next,m.since+30000); } }
    if (next < Infinity) await this.state.storage.setAlarm(next);
  }); }
}
