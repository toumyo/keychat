import assert from 'node:assert/strict';
import { mkdtemp,rm,readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { newPrivateKey,accountOf,keypair,randomId,random,encrypt,dmRoomIdOf } from '../src/client/crypto.js';
import { signPersonal } from '../src/shared/eth.js';
import { loginMessage,helloMessage,packetMessage,inviteMessage } from '../src/shared/protocol.js';
const temp = await mkdtemp(join(tmpdir(),'keychat-e2e-'));
await build({entryPoints:['src/runtime.js'],outfile:join(temp,'worker.mjs'),bundle:true,format:'esm',platform:'browser',external:['cloudflare:workers']});
const mf = new Miniflare(convertV4MiniflareOptions({modules:true,script:await readFile(join(temp,'worker.mjs'),'utf8'),compatibilityDate:'2026-11-01',bindings:{LOCAL_DEV:'true'},durableObjects:{ROOMS:{className:'Channel',useSQLite:true},FILES:{className:'FileObject',useSQLite:true},GATE:{className:'Gate',useSQLite:true},DIRECTORY:{className:'Directory',useSQLite:true}},r2Buckets:['FILES_BUCKET']}));
const clients=[];let checks=0;const ok = (name)=>{checks++;console.log('PASS',name);};
function wait(c,predicate,timeout=5000) { const found=c.events.find(predicate); if(found)return Promise.resolve(found); return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{c.waiters=c.waiters.filter(x=>x!==entry);reject(new Error('Timed out waiting for event; got '+JSON.stringify(c.events)));},timeout);const entry={predicate,resolve:d=>{clearTimeout(timer);resolve(d);}};c.waiters.push(entry);}); }
async function client(priv,channel,options={}) {
 const me=accountOf(priv), local=options.local || {...keypair(),session:randomId()};
 const hello={epk:local.pub,session:local.session,kind:channel.startsWith('inbox:')?'inbox':options.kind || 'room',offline:!!options.offline,maxMembers:options.limit || 32,peers:options.peers || []};
 const path=channel.startsWith('inbox:')?'/api/v2/inbox/'+channel.slice(6)+'/ws':'/api/v2/room/'+channel.slice(5)+'/ws';
 const response=await mf.dispatchFetch('http://localhost'+path,{headers:{Upgrade:'websocket',Origin:'http://localhost'}});assert.equal(response.status,101);
 const c={ws:response.webSocket,me,priv,local,hello,events:[],waiters:[]};clients.push(c);c.ws.accept();
 c.ws.addEventListener('message',e=>{const d=JSON.parse(e.data);c.events.push(d);for(const w of [...c.waiters])if(w.predicate(d)){c.waiters=c.waiters.filter(x=>x!==w);w.resolve(d);}});
 const challenge=await wait(c,d=>d.t==='challenge');c.ws.send(JSON.stringify({t:'auth',address:me.address,hello,helloSig:signPersonal(helloMessage('localhost',channel,hello),priv),sig:signPersonal(loginMessage('localhost',channel,challenge.nonce,hello),priv)}));
 c.ready=await wait(c,d=>d.t==='ready'||d.fatal);return c;
}
async function packet(c,room,changes={}) {const d={v:2,t:'packet',id:randomId(),from:c.me.address,to:null,ts:Date.now(),sid:c.local.session,kind:'group',header:{epoch:randomId(),n:0,revision:(()=>{const e=[...c.events].reverse().find(d=>d.config?.revision || d.revision);return e?.revision || e?.config?.revision || 1;})()},...await encrypt(random(32),'ciphertext test','ctx'),...changes};d.sig=signPersonal(packetMessage('localhost',room,d),c.priv);return d;}
try {
 const A=newPrivateKey(),B=newPrivateKey(),X=newPrivateKey(),room='1'.repeat(64);
 const a=await client(A,'room:'+room),b=await client(B,'room:'+room);assert.equal(a.ready.t,'ready');assert.equal(b.ready.members.length,2);ok('signed authentication and peer presence');
 await wait(a,d=>d.t==='join'&&d.member.address===b.me.address);
 const m=await packet(a,room);a.ws.send(JSON.stringify(m));await wait(b,d=>d.id===m.id);ok('signed ciphertext relay');
 a.ws.send(JSON.stringify(m));await wait(a,d=>d.error==='Replay rejected');assert.equal(b.events.filter(d=>d.id===m.id).length,1);ok('duplicate packet rejected');
 const stale=await packet(a,room,{ts:Date.now()-121000});a.ws.send(JSON.stringify(stale));await wait(a,d=>d.error==='Invalid or expired packet');ok('strict two-minute timestamp window');
 const wrong=await packet(a,room);wrong.sig=signPersonal(packetMessage('localhost',room,wrong),X);a.ws.send(JSON.stringify(wrong));await wait(a,d=>d.error==='Bad signature');ok('forged sender rejected');
 const inbox=await client(B,'inbox:'+b.me.address);assert.equal(inbox.ready.t,'ready');
 const body={id:randomId(),from:accountOf(A).address,to:b.me.address,ts:Date.now(),offline:false};const invitation={...body,sig:signPersonal(inviteMessage('localhost',body),A)};
 const sendInvite=()=>mf.dispatchFetch('http://localhost/api/v2/inbox/'+b.me.address+'/ping',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(invitation)});
 assert.equal((await sendInvite()).status,200);await wait(inbox,d=>d.t==='invite');assert.equal((await sendInvite()).status,409);ok('invitation authenticity and persistent replay guard');
 const peers=[accountOf(A).address,b.me.address].sort(),dm=dmRoomIdOf(...peers);const outsider=await client(X,'room:'+dm,{kind:'dm',peers});assert.equal(outsider.ready.fatal,true);ok('third identity cannot join a DM');
 const limited='2'.repeat(64);const l1=await client(A,'room:'+limited,{limit:2}),l2=await client(B,'room:'+limited,{limit:2}),l3=await client(X,'room:'+limited,{limit:2});assert.equal(l3.ready.error,'Room full');ok('room member cap enforced');
 const kick=await packet(l1,limited,{kind:'control',header:{action:'kick',target:l2.me.address}});l1.ws.send(JSON.stringify(kick));await wait(l2,d=>d.error==='kicked');const banned=await client(B,'room:'+limited,{limit:2});assert.match(banned.ready.error,/banned/);ok('owner removal prevents re-entry');
 const offline='3'.repeat(64);const oa=await client(A,'room:'+offline,{offline:true}),ob=await client(B,'room:'+offline,{offline:true});await wait(oa,d=>d.t==='join'&&d.member.address===ob.me.address);ob.ws.close();await new Promise(r=>setTimeout(r,100));
 const queued=await packet(oa,offline);oa.ws.send(JSON.stringify(queued));await wait(oa,d=>d.t==='sent'&&d.id===queued.id);
 const resumed=await client(B,'room:'+offline,{offline:true,local:ob.local});const hist=await wait(resumed,d=>d.t==='history'&&d.packet.id===queued.id);assert.ok(hist.expires>Date.now());resumed.ws.send(JSON.stringify({t:'ack',id:queued.id}));ok('offline delivery only to matching saved session');
 const sid=randomId();oa.ws.send(JSON.stringify({t:'service',id:sid,op:'file'}));const f=(await wait(oa,d=>d.t==='service'&&d.id===sid)).result;assert.ok(f.permit);
 const content=new Uint8Array(256).fill(42);const denied=await mf.dispatchFetch('http://localhost/api/v2/file/'+f.id,{method:'PUT',body:content});assert.equal(denied.status,403);
 const uploads=await Promise.all([0,1].map(()=>mf.dispatchFetch('http://localhost/api/v2/file/'+f.id,{method:'PUT',headers:{Authorization:'Bearer '+f.permit},body:content})));assert.deepEqual(uploads.map(r=>r.status).sort(),[200,403]);const downloaded=await mf.dispatchFetch('http://localhost/api/v2/file/'+f.id);assert.deepEqual(new Uint8Array(await downloaded.arrayBuffer()),content);ok('R2 ciphertext upload requires a one-use authenticated permit');
 assert.equal((await mf.dispatchFetch('http://localhost/api/room/'+room+'/ws')).status,426);assert.equal((await mf.dispatchFetch('http://localhost/api/v2/room/'+room+'/ws',{headers:{Upgrade:'websocket',Origin:'https://evil.example'}})).status,403);ok('v1 and cross-origin downgrade paths rejected');
 console.log(`ALL PASS: ${checks} Miniflare integration checks`);
} finally {for(const c of clients)try{c.ws.close();}catch{} await mf.dispose();await rm(temp,{recursive:true,force:true});}
