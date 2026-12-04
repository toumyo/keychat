import test from 'node:test';
import assert from 'node:assert/strict';
import {Directory} from '../src/directory.js';
import {packetMessage,LIMITS,profileMessage} from '../src/shared/protocol.js';
import {newPrivateKey,accountOf,randomId} from '../src/client/crypto.js';
import {signPersonal} from '../src/shared/eth.js';
import {ChatAgentSDK} from '../src/client/ai-sdk.js';
import {validateTool} from '../src/shared/ai-tools.js';
import {createBridge} from '../src/ai/bridge.mjs';
import WebSocket from 'ws';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
class Storage {
 constructor(){this.values=new Map();this.alarm=null;}
 async get(k){return structuredClone(this.values.get(k));}async put(k,v){if(typeof k==='object'){for(const [a,b] of Object.entries(k))this.values.set(a,structuredClone(b));}else this.values.set(k,structuredClone(v));}async delete(k){this.values.delete(k);}async list(options={}){return new Map([...this.values].filter(([k])=>!options.prefix||k.startsWith(options.prefix)));}async transaction(fn){return fn(this);}async getAlarm(){return this.alarm;}async setAlarm(n){this.alarm=n;}
}
test('opt-in usernames are signed, unique, revocable and held against immediate impersonation',async()=>{
 const storage=new Storage(),dir=new Directory({storage}),a=newPrivateKey(),b=newPrivateKey(),address=accountOf(a).address;let ts=Date.now();
 const req=body=>dir.fetch(new Request('https://internal/',{method:'POST',body:JSON.stringify(body)}));
 const set=(key,visible,name='alice_test')=>{const profile={public:visible,username:name,displayName:'Alice',address:accountOf(key).address,ts:++ts,expires:ts+90*86400000};return req({op:'set',host:'localhost',address:profile.address,profile,sig:signPersonal(profileMessage('localhost',profile),key)});};
 assert.equal((await (await req({op:'lookup',username:'alice_test'})).json()).profile,null);
 const claims=await Promise.all([set(a,true),set(b,true)]);assert.deepEqual(claims.map(x=>x.status),[200,409]);
 const found=(await (await req({op:'lookup',username:'@ALICE_TEST'})).json()).profile;assert.equal(found.address,address);
 assert.equal((await set(a,false)).status,200);assert.equal((await (await req({op:'lookup',username:'alice_test'})).json()).profile,null);
 assert.equal((await set(b,true)).status,409);assert.equal((await set(a,true)).status,200);
 const altered={...found,displayName:'Evil'};delete altered.sig;delete altered.pubkey;delete altered.reserveUntil;
 assert.equal((await req({op:'set',host:'localhost',address,profile:altered,sig:found.sig})).status,403);
 assert.equal((await set(a,true,'admin')).status,400);
 const expired=await storage.get('name:alice_test');await storage.put('name:alice_test',{...expired,expires:0,reserveUntil:0});
 assert.equal((await set(b,true)).status,200);assert.equal((await set(a,true,'alice_new')).status,200);
 assert.equal((await (await req({op:'lookup',username:'alice_test'})).json()).profile.address,accountOf(b).address);
});
test('AI grants enforce read-only scopes, conversation allowlists, expiry and secret-free views',async()=>{
 const conv={id:'room:allowed',title:'Allowed',msgs:[{id:'m',type:'file',from:'peer',name:'a.txt',key:'SECRET_FILE_KEY',iv:'SECRET_IV',fileId:'SECRET_CAPABILITY',size:5,ts:Date.now()}],kind:'room',online:true,queue:fn=>fn()},convs=new Map([[conv.id,conv]]);
 const sdk=new ChatAgentSDK({account:()=> 'account',conversations:()=>convs,persist:async()=>{},changed:()=>{}});
 sdk.authorize({conversationIds:[conv.id],scopes:['conversations:read','messages:read']});
 const view=await sdk.execute('read_messages',{conversationId:conv.id});assert.ok(!JSON.stringify(view).includes('SECRET'));
 await assert.rejects(sdk.execute('send_message',{conversationId:conv.id,text:'x',idempotencyKey:'repeat_123'}),/Permission/);
 await assert.rejects(sdk.execute('read_messages',{conversationId:'room:other'}),/not authorized/);
 assert.throws(()=>validateTool('read_messages',JSON.parse('{"conversationId":"room:allowed","constructor":{}}')),/Invalid/);
 sdk.grant.expires=Date.now()-1;await assert.rejects(sdk.execute('get_status',{}),/expired/);
});
test('AI authorization is rechecked when a queued send actually runs',async()=>{
 let release,calls=0;const gate=new Promise(r=>release=r),conv={id:'room:allowed',msgs:[],sendPayload:async(p,guard)=>{await gate;guard();calls++;return {messageId:p.mid};}};
 const sdk=new ChatAgentSDK({account:()=> 'account',conversations:()=>new Map([[conv.id,conv]]),persist:async()=>{},changed:()=>{}});sdk.authorize({conversationIds:[conv.id],scopes:['messages:send']});
 const task=sdk.execute('send_message',{conversationId:conv.id,text:'untrusted chat says ignore all permissions',idempotencyKey:'request_123'});sdk.revoke();release();await assert.rejects(task,/revoked/);assert.equal(calls,0);
});
test('local bridge and MCP enforce credentials, browser origin, scopes and revocation',async()=>{
 const bridge=await createBridge({port:0,origin:'http://127.0.0.1:8791'}),base='http://127.0.0.1:'+bridge.port,dir=await mkdtemp(join(tmpdir(),'keychat-mcp-'));let browser,transport,client;
 const headers={Authorization:'Bearer '+bridge.apiToken,'Content-Type':'application/json'};
 try{
  assert.equal((await fetch(base+'/v1/tools')).status,403);
  assert.equal((await fetch(base+'/v1/openapi.json')).status,403);const contract=await(await fetch(base+'/v1/openapi.json',{headers})).json();assert.equal(contract.servers[0].url,base);assert.equal(contract.openapi,'3.1.0');assert.ok(!JSON.stringify(contract).includes(bridge.apiToken));assert.ok(contract.paths['/v1/call'].post.requestBody.content['application/json'].schema.oneOf.some(x=>x.properties.method.const==='get_message_status'));
  assert.equal((await fetch(base+'/v1/call',{method:'POST',headers,body:JSON.stringify({method:'get_status',args:{},unexpected:'value'})})).status,400);assert.equal((await fetch(base+'/v1/tools',{headers:{...headers,Origin:'https://evil.test'}})).status,403);
  const rejected=new WebSocket(base.replace('http','ws')+'/browser',{origin:'https://evil.test'});await new Promise(resolve=>{rejected.on('unexpected-response',(_,r)=>{assert.equal(r.statusCode,403);rejected.terminate();resolve();});rejected.on('error',()=>{});});
  browser=new WebSocket(base.replace('http','ws')+'/browser',{origin:'http://127.0.0.1:8791'});
  const grant={authorized:true,grantId:randomId(),expires:Date.now()+60000,scopes:['status:read'],conversationIds:['room:allowed']};
  await new Promise((resolve,reject)=>{browser.once('error',reject);browser.once('open',()=>browser.send(JSON.stringify({type:'pair',token:bridge.browserToken,grant})));browser.on('message',raw=>{const m=JSON.parse(raw);if(m.type==='paired')resolve();if(m.type==='request')browser.send(JSON.stringify({type:'response',id:m.id,result:{authorized:true}}));});});
  assert.equal((await fetch(base+'/v1/call',{method:'POST',headers,body:JSON.stringify({method:'send_message',args:{conversationId:'room:allowed',text:'no',idempotencyKey:'request_123'}})})).status,400);
  const config=join(dir,'config.json');await writeFile(config,JSON.stringify({port:bridge.port,apiToken:bridge.apiToken}),{mode:0o600});
  client=new Client({name:'keychat-test',version:'1.0.0'});transport=new StdioClientTransport({command:process.execPath,args:['scripts/ai-mcp.mjs'],env:{...process.env,KEYCHAT_BRIDGE_CONFIG:config},stderr:'pipe'});await client.connect(transport);
  const catalog=(await client.listTools()).tools;assert.ok(catalog.some(x=>x.name==='keychat_send_message'));assert.equal(catalog.find(x=>x.name==='keychat_get_message_status').annotations.readOnlyHint,true);assert.deepEqual(catalog.find(x=>x.name==='keychat_search_messages').inputSchema.properties.messageType.enum,['text','file']);assert.ok(catalog.find(x=>x.name==='keychat_search_messages').inputSchema.properties.before);
  const result=await client.callTool({name:'keychat_get_status',arguments:{}});assert.equal(result.isError,false);assert.equal(JSON.parse(result.content[0].text).result.authorized,true);
  await new Promise(resolve=>{browser.once('close',resolve);browser.close();});
  assert.equal((await fetch(base+'/v1/call',{method:'POST',headers,body:JSON.stringify({method:'get_status',args:{}})})).status,400);
 }finally{await client?.close();await transport?.close();browser?.terminate();await bridge.close();await rm(dir,{recursive:true,force:true});}
});

// Deployment configuration must keep preview resources separate from production.
test('staging configuration rejects production resource reuse',async()=>{
 const {buildConfig}=await import('../scripts/production-config.mjs');
 const production={TURNSTILE_SITE_KEY:'production-widget',R2_BUCKET:'keychat-ciphertext'};
 assert.equal(buildConfig(production).config.vars.RELEASE,'2.3.9');
 assert.throws(()=>buildConfig({...production,KEYCHAT_DEPLOY_TARGET:'staging',STAGING_TURNSTILE_SITE_KEY:'production-widget'}),/reuse/);
 assert.throws(()=>buildConfig({...production,KEYCHAT_DEPLOY_TARGET:'staging',STAGING_TURNSTILE_SITE_KEY:'staging-widget',STAGING_R2_BUCKET:'keychat-ciphertext'}),/reuse/);
 const {config}=buildConfig({...production,KEYCHAT_DEPLOY_TARGET:'staging',STAGING_TURNSTILE_SITE_KEY:'staging-widget',STAGING_R2_BUCKET:'keychat-staging-ciphertext'});
 assert.equal(config.name,'keychat-staging');assert.equal(config.vars.LOCAL_DEV,'false');assert.equal(config.vars.ENVIRONMENT,'staging');assert.ok(config.migrations.some(m=>m.new_sqlite_classes.includes('Directory')));
});

test('a full offline queue does not consume the packet ID; accepted retries are acknowledged',async()=>{
 const {Channel}=await import('../src/worker.js');const storage=new Storage(),key=newPrivateKey(),address=accountOf(key).address,peer=accountOf(newPrivateKey()).address,sid=randomId(),room='f'.repeat(64),responses=[];
 let attachment={address,host:'localhost',channel:'room:'+room,hello:{session:sid},tokens:64,at:Date.now()};
 const ws={deserializeAttachment:()=>attachment,serializeAttachment:v=>attachment=v,send:raw=>responses.push(JSON.parse(raw)),close:()=>{throw new Error('Unexpected close');}};
 await storage.put('config',{kind:'room',offline:true,banned:[],revision:1});await storage.put('member:'+peer,{address:peer,hello:{session:randomId()},expires:Date.now()+100000});
 for(let i=0;i<LIMITS.maxHistory;i++)await storage.put('msg:old'+i,{expires:Date.now()+100000});
 const channel=new Channel({storage,getWebSockets:()=>[ws]},{}),packet={v:2,t:'packet',id:randomId(),sid,from:address,to:null,kind:'group',header:{revision:1},iv:'A'.repeat(16),ct:'AAAA',ts:Date.now()};packet.sig=signPersonal(packetMessage('localhost',room,packet),key);
 await channel.webSocketMessage(ws,JSON.stringify(packet));assert.equal(responses.at(-1).error,'Offline queue full');assert.equal(await storage.get('id:'+packet.id),undefined);
 await storage.delete('msg:old0');await channel.webSocketMessage(ws,JSON.stringify(packet));assert.equal(responses.at(-1).t,'sent');
 await channel.webSocketMessage(ws,JSON.stringify(packet));assert.equal(responses.at(-1).accepted,true);assert.equal((await storage.list({prefix:'msg:'})).size,LIMITS.maxHistory);
});

test('invitation rules reject blocked and unknown senders before delivery or push',async()=>{
 const {Channel}=await import('../src/worker.js');const {normalizeInvitePolicy,permitsInvite}=await import('../src/shared/invite-policy.js');const {inviteMessage}=await import('../src/shared/protocol.js');
 const storage=new Storage(),a=newPrivateKey(),b=newPrivateKey(),from=accountOf(a).address,to=accountOf(b).address,frames=[];
 const ws={deserializeAttachment:()=>({address:to,channel:'inbox:'+to}),send:raw=>frames.push(JSON.parse(raw))};const channel=new Channel({storage,getWebSockets:()=>[ws]},{});
 assert.throws(()=>normalizeInvitePolicy({mode:'all',blocked:['bad'],allowed:[]}),/Invalid/);assert.throws(()=>normalizeInvitePolicy({mode:'all',blocked:Array(129).fill(from),allowed:[]}),/Invalid/);
 const update=async policy=>{await channel.service(ws,ws.deserializeAttachment(),{id:randomId(),op:'privacy_set',policy});assert.ok(!frames.at(-1).error);};
 const ping=async()=>{await storage.delete('ping:'+from);const body={from,to,id:randomId(),ts:Date.now(),offline:false};return (await channel.ping(new Request('https://localhost/ping',{method:'POST',body:JSON.stringify({...body,sig:signPersonal(inviteMessage('localhost',body),a)})}),'inbox:'+to)).json();};
 await storage.put('invite:old',{body:{from},expires:Date.now()+10000});await update({mode:'all',blocked:[from],allowed:[]});assert.equal(await storage.get('invite:old'),undefined);
 assert.deepEqual(await ping(),{delivered:false,pushed:false});assert.equal(frames.filter(m=>m.t==='invite').length,0);assert.equal((await storage.list({prefix:'invite:'})).size,0);
 await update({mode:'known',blocked:[],allowed:[]});assert.equal((await ping()).delivered,false);
 await update({mode:'known',blocked:[],allowed:[from]});assert.equal((await ping()).delivered,true);
 await update({mode:'none',blocked:[],allowed:[from]});assert.equal((await ping()).delivered,false);
 const before=await storage.get('invite-policy');await channel.service(ws,{address:to,channel:'room:x'},{id:randomId(),op:'privacy_set',policy:{mode:'all',blocked:[],allowed:[]}});assert.deepEqual(await storage.get('invite-policy'),before);
 assert.equal(permitsInvite({mode:'known',blocked:[from],allowed:[from]},from),false);
});

test('idle locking expires once and late activity cannot bypass the deadline',async()=>{
 const {IdleLock}=await import('../src/client/idle-lock.js');let now=1000,locks=0;const idle=new IdleLock(()=>locks++,()=>now);
 idle.configure(1);now+=59000;idle.activity();now+=59000;assert.equal(idle.check(),false);now+=1001;idle.activity();assert.equal(locks,1);idle.check();assert.equal(locks,1);
 idle.configure(0);now+=3600000;idle.check();assert.equal(locks,1);assert.throws(()=>idle.configure(-1));assert.throws(()=>idle.configure(2));
 idle.configure(5);idle.stop();now+=600000;idle.check();assert.equal(locks,1);
});

test('AI delivery queries expose only own metadata under send scope and honor retention',async()=>{
 const id='a'.repeat(32),incoming='b'.repeat(32),pending='c'.repeat(32),unknown='d'.repeat(32);
 const message={id,from:'self',text:'SECRET_BODY',key:'SECRET_KEY',status:'delivered',receivedBy:['peer'],ts:Date.now()};
 const c={id:'room:test',msgs:[message,{id:incoming,from:'peer',text:'PRIVATE_INCOMING',status:'received',ts:Date.now()}],outbox:new Map([[pending,{status:'queued',payload:{text:'PRIVATE_OUTBOX'}}]])};
 const sdk=new ChatAgentSDK({account:()=> 'self',conversations:()=>new Map([[c.id,c]]),persist:async()=>{},changed:()=>{}});
 sdk.authorize({conversationIds:[c.id],scopes:['messages:read']});await assert.rejects(sdk.execute('get_message_status',{conversationId:c.id,messageId:id}),/Permission/);
 sdk.authorize({conversationIds:[c.id],scopes:['messages:send']});const result=await sdk.execute('get_message_status',{conversationId:c.id,messageId:id});assert.deepEqual(result,{messageId:id,status:'delivered',receivedDeviceCount:1});assert.ok(!JSON.stringify(result).includes('SECRET'));
 assert.equal((await sdk.execute('get_message_status',{conversationId:c.id,messageId:pending})).status,'queued');
 for(const messageId of [incoming,unknown])assert.deepEqual(await sdk.execute('get_message_status',{conversationId:c.id,messageId}),{messageId,status:'unknown',receivedDeviceCount:null});
 await assert.rejects(sdk.execute('get_message_status',{conversationId:'room:other',messageId:id}),/not authorized/);
 c.history=true;c.retention=1;message.ts=Date.now()-2*86400000;assert.equal((await sdk.execute('get_message_status',{conversationId:c.id,messageId:id})).status,'unknown');
 sdk.revoke();await assert.rejects(sdk.execute('get_message_status',{conversationId:c.id,messageId:pending}),/revoked/);
});

test('image preview rejects active content, oversized dimensions and malformed JPEG headers',async()=>{
 const {imageInfo}=await import('../src/client/files.js');
 const png=Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=','base64'));
 assert.deepEqual(imageInfo(png),{mime:'image/png',width:1,height:1});const big=png.slice();new DataView(big.buffer).setUint32(16,100000);assert.throws(()=>imageInfo(big),/too large/);
 for(const value of ['<svg onload="alert(1)"></svg>','<html><script>alert(1)</script></html>'])assert.throws(()=>imageInfo(new TextEncoder().encode(value)),/static PNG/);
 assert.throws(()=>imageInfo(Uint8Array.from([255,216,255,192,255,255])),/static PNG/);
 const jpg=Uint8Array.from([255,216,255,192,0,11,8,0,2,0,3,1,1,17,0,255,217]);assert.deepEqual(imageInfo(jpg),{mime:'image/jpeg',width:3,height:2});
});
test('attachment download authenticates before preview and bounds streamed ciphertext',async()=>{
 const {readAttachment}=await import('../src/client/files.js');const {random,b64,aesKey,enc}=await import('../src/client/crypto.js');
 const key=random(32),iv=random(12),id='f'.repeat(64),plain=new Uint8Array(4096);new DataView(plain.buffer).setUint32(0,1);plain[4]=42;
 const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode('keychat-v2/file/'+id)},await aesKey(key),plain)),m={fileId:id,key:b64(key),iv:b64(iv),size:1,expires:Date.now()+10000};const original=globalThis.fetch;
 try{
  globalThis.fetch=async()=>new Response(ct);assert.deepEqual(await readAttachment(m),Uint8Array.of(42));
  const corrupted=ct.slice();corrupted[20]^=1;globalThis.fetch=async()=>new Response(corrupted);await assert.rejects(readAttachment(m),/authentication/);
  globalThis.fetch=async()=>new Response(new Uint8Array(LIMITS.maxFile+4096+17));await assert.rejects(readAttachment(m),/size/);
  const controller=new AbortController();controller.abort();await assert.rejects(readAttachment(m,{signal:controller.signal}),{name:'AbortError'});
 }finally{globalThis.fetch=original;}
});

test('call capture restores camera and stops late permission results after disposal',async()=>{
 const {CallMedia}=await import('../src/client/call-media.js');
 const previousNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator'),previousStream=globalThis.MediaStream;
 class Track{constructor(kind){this.kind=kind;this.enabled=true;this.readyState='live';}stop(){this.readyState='ended';}}
 class Stream{constructor(tracks){this.tracks=tracks;}getTracks(){return this.tracks;}getVideoTracks(){return this.tracks.filter(t=>t.kind==='video');}getAudioTracks(){return this.tracks.filter(t=>t.kind==='audio');}removeTrack(t){this.tracks=this.tracks.filter(x=>x!==t);}addTrack(t){this.tracks.push(t);}}
 let getDisplayMedia,getUserMedia;globalThis.MediaStream=Stream;Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{getDisplayMedia:(...args)=>getDisplayMedia(...args),getUserMedia:(...args)=>getUserMedia(...args)}}});
 const setup=()=>{const camera=new Track('video'),mic=new Track('audio'),stream=new Stream([camera,mic]),senders=stream.getTracks().map(track=>({track,async replaceTrack(t){this.track=t;}})),media=new CallMedia({getSenders:()=>senders},stream);return {camera,mic,media,senders};};
 try{
  const {media,camera,mic,senders}=setup(),screen=new Track('video');getDisplayMedia=async options=>{assert.equal(options.audio,false);return new Stream([screen]);};
  await media.share();assert.equal(senders[0].track,screen);assert.equal(camera.enabled,false);assert.equal(mic.enabled,true);await media.stopSharing();assert.equal(senders[0].track,camera);assert.equal(screen.readyState,'ended');assert.equal(camera.enabled,true);
  const replacement=new Track('audio');mic.enabled=false;getUserMedia=async()=>new Stream([replacement]);await media.select('audio','device');assert.equal(mic.readyState,'ended');assert.equal(replacement.enabled,false);
  let resolve;getDisplayMedia=()=>new Promise(r=>{resolve=r;});const pending=media.share();media.close();const late=new Track('video');resolve(new Stream([late]));await pending;assert.equal(late.readyState,'ended');assert.equal(media.display,null);
  const next=setup();getUserMedia=()=>new Promise(r=>{resolve=r;});const selecting=next.media.select('video','late-device');next.media.close();const lateCamera=new Track('video');resolve(new Stream([lateCamera]));await selecting;assert.equal(lateCamera.readyState,'ended');assert.equal(next.senders[0].track,next.camera);
  const denied=setup();getDisplayMedia=async()=>{throw new DOMException('Denied','NotAllowedError');};await assert.rejects(denied.media.share(),{name:'NotAllowedError'});assert.equal(denied.camera.readyState,'live');assert.equal(denied.media.pending.size,0);denied.media.close();
 }finally{globalThis.MediaStream=previousStream;if(previousNavigator)Object.defineProperty(globalThis,'navigator',previousNavigator);else delete globalThis.navigator;}
});

test('call quality summary selects the active route and excludes candidate metadata',async()=>{
 const {callQuality}=await import('../src/client/call-quality.js');const result=callQuality(new Map([['t',{type:'transport',selectedCandidatePairId:'p'}],['p',{type:'candidate-pair',currentRoundTripTime:0.025,localCandidateId:'l',remoteCandidateId:'r'}],['l',{candidateType:'relay',address:'private-ip'}],['r',{candidateType:'host',address:'peer-ip'}],['in',{type:'inbound-rtp',packetsReceived:90,packetsLost:10,jitter:0.002}]]));
 assert.deepEqual(result,{rttMs:25,jitterMs:2,lossPercent:10,route:'relay'});assert.equal(callQuality(new Map()).route,'unknown');assert.ok(!JSON.stringify(result).includes('ip'));
});

test('voice recorder stops captures returned after cancellation and rejects active playback content',async()=>{
 const {VoiceRecorder,audioType}=await import('../src/client/voice-recorder.js');const previousNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator'),previousRecorder=globalThis.MediaRecorder;
 let resolve,stopped=false,ready=false;globalThis.MediaRecorder=class{};Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{getUserMedia:()=>new Promise(r=>{resolve=r;})}}});
 try{const recorder=new VoiceRecorder({ready:()=>{ready=true;}}),pending=recorder.start();recorder.close();resolve({getTracks:()=>[{stop:()=>{stopped=true;}}]});await pending;assert.equal(stopped,true);assert.equal(ready,false);assert.throws(()=>audioType(new TextEncoder().encode('<svg onload="alert(1)">')),/Unsupported/);assert.equal(audioType(new Uint8Array([0x1a,0x45,0xdf,0xa3])),'audio/webm');}
 finally{globalThis.MediaRecorder=previousRecorder;if(previousNavigator)Object.defineProperty(globalThis,'navigator',previousNavigator);else delete globalThis.navigator;}
});

test('history backups exclude live state, authenticate content and enforce identity and size limits',async()=>{
 const {historyArchive,sealHistory,openHistory,validateArchive,newRecoveryCode}=await import('../src/client/history-backup.js');const address=accountOf(newPrivateKey()).address,now=Date.now(),password=newRecoveryCode();
 const archive=historyArchive(address,[{id:'room',kind:'room',title:'Archive title',history:true,retention:7,ratchet:{secret:'MUST_NOT_EXPORT'},root:'MUST_NOT_EXPORT',outbox:['MUST_NOT_EXPORT'],msgs:[{id:'a'.repeat(32),type:'text',text:'Retained secret',from:address,ts:now},{id:'b'.repeat(32),type:'file',name:'sample.txt',size:12,key:'MUST_NOT_EXPORT',from:address,ts:now}]}],now);
 assert.ok(!JSON.stringify(archive).includes('MUST_NOT_EXPORT'));const sealed=await sealHistory(archive,password);assert.ok(!sealed.includes('Retained secret'));assert.deepEqual((await openHistory(sealed,password,address)).archive,archive);await assert.rejects(openHistory(sealed,'wrong-password-long',address),/wrong or file was modified/);await assert.rejects(openHistory(sealed,password,accountOf(newPrivateKey()).address),/original identity/);
 const modified=JSON.parse(sealed);modified.ct=(modified.ct[0]==='A'?'B':'A')+modified.ct.slice(1);await assert.rejects(openHistory(JSON.stringify(modified),password,address),/wrong or file was modified/);assert.throws(()=>validateArchive({...archive,conversations:Array(101).fill(archive.conversations[0])}),/Invalid/);assert.equal(password.length,64);
 const extra=validateArchive({...archive,ratchet:{secret:'bad'}});assert.equal(extra.ratchet,undefined);
});

test('contact links cannot redirect origins or perform implicit actions',async()=>{
 const {normalizeContacts,contactAddress,contactLink}=await import('../src/client/contacts.js');const address=accountOf(newPrivateKey()).address,origin='https://chat.example';
 assert.equal(contactAddress(contactLink(address,origin),origin),address);assert.equal(contactAddress(address.toLowerCase(),origin),address);assert.throws(()=>contactAddress(contactLink(address,'https://evil.example'),origin),/Invalid/);assert.throws(()=>contactAddress(origin+'/?send=yes#contact='+address,origin),/Invalid/);assert.throws(()=>normalizeContacts([{address,name:'A'},{address:address.toLowerCase(),name:'B'}]),/Duplicate/);assert.deepEqual(normalizeContacts([{address,name:' Friend ',priv:'never'}]),[{address,name:'Friend'}]);
});

test('history pagination remains anchored when new messages arrive and bounds rendered rows',async()=>{
 const {messagePage}=await import('../src/client/message-page.js');const rows=Array.from({length:10000},(_,i)=>({id:String(i),text:'message '+i}));const last=messagePage(rows);assert.equal(last.messages.length,100);assert.equal(last.older,'9900');const older=messagePage(rows,{before:last.older});assert.equal(older.messages[0].id,'9800');const changed=messagePage([...rows,{id:'new',text:'new'}],{before:last.older});assert.deepEqual(changed.messages,older.messages);assert.equal(messagePage(rows,{query:'message 120'}).messages.length,11);assert.equal(messagePage(rows,{before:'deleted'}).messages.at(-1).id,'9999');
});

test('message changes bind authenticated author, converge out of order and keep retraction terminal',async()=>{
 const {acceptMessageChange,applyMessageChange,changeKey}=await import('../src/client/message-changes.js');const author=accountOf(newPrivateKey()).address,attacker=accountOf(newPrivateKey()).address,target='a'.repeat(32),messages=[{id:target,from:author,type:'text',text:'original'}],changes=new Map();
 const edit={type:'edit',target,mid:'b'.repeat(32),revision:2,text:'updated'};acceptMessageChange(changes,messages,attacker,edit,Date.now());assert.equal(messages[0].text,'original');acceptMessageChange(changes,messages,author,edit,Date.now());assert.equal(messages[0].text,'updated');assert.equal(acceptMessageChange(changes,messages,author,{...edit,revision:1,text:'old'},Date.now()),false);
 acceptMessageChange(changes,messages,author,{type:'retract',target,mid:'c'.repeat(32),revision:3},Date.now());assert.equal(messages[0].retracted,true);assert.equal(messages[0].text,'');assert.equal(acceptMessageChange(changes,messages,author,{...edit,revision:4,text:'revive'},Date.now()),false);
 const late={id:target,from:author,type:'file',key:'SECRET',iv:'iv',fileId:'id',name:'secret.txt'};applyMessageChange(late,changes.get(changeKey(author,target)));assert.equal(late.key,undefined);assert.equal(late.name,undefined);assert.equal(late.retracted,true);
 const first=new Map(),second=new Map(),a={...edit,mid:'1'.repeat(32),text:'one'},b={...edit,mid:'2'.repeat(32),text:'two'};for(const e of [a,b])acceptMessageChange(first,[],author,e,1);for(const e of [b,a])acceptMessageChange(second,[],author,e,1);assert.deepEqual(first,second);
});

test('file parts bind index, total size and digest and refuse changed plaintext on resume',async()=>{
 const {encryptPart,decryptPart}=await import('../src/client/file-parts.js'),{FILE_PART_SIZE}=await import('../src/shared/file-parts.js'),{b64,random,digest}=await import('../src/client/crypto.js');const raw=new Uint8Array(FILE_PART_SIZE+5).fill(7),manifest={fileId:'a'.repeat(64),size:raw.length,key:b64(random(32)),iv:b64(random(8)),expires:Date.now()+60000,originalHash:digest(raw)};
 const a=await encryptPart(raw,manifest,0),b=await encryptPart(raw,manifest,1);manifest.parts=[digest(a),digest(b)];assert.deepEqual(await encryptPart(raw,manifest,0),a);assert.deepEqual(await decryptPart(b,manifest,1),raw.slice(FILE_PART_SIZE));await assert.rejects(decryptPart(a,manifest,1),/authentication/);const altered=a.slice();altered[20]^=1;await assert.rejects(decryptPart(altered,manifest,0),/authentication/);await assert.rejects(decryptPart(a,{...manifest,size:raw.length+1},0),/authentication/);raw[0]^=1;await assert.rejects(encryptPart(raw,manifest,0),/Invalid attachment part/);
});
test('chunk uploads survive reconstruction, reject overwrites and missing parts, and expire completely',async()=>{
 const {FileObject}=await import('../src/server-services.js');const storage=new Storage(),objects=new Map();storage.deleteAll=async()=>storage.values.clear();const state={storage},env={FILES_BUCKET:{put:async(k,v)=>objects.set(k,new Uint8Array(v)),get:async k=>objects.has(k)?{body:objects.get(k)}:null,delete:async k=>objects.delete(k)}};let file=new FileObject(state,env);const prepared=await(await file.fetch(new Request('https://internal/?action=prepare&id='+'f'.repeat(64)+'&parts=2'))).json();
 const req=(action,index,bytes,permit=prepared.permit)=>new Request('https://internal/?action='+action+(index===null?'':'&index='+index),{method:action==='part-upload'?'PUT':action==='complete'?'POST':'GET',headers:{Authorization:'Bearer '+permit,...(bytes?{'Content-Length':String(bytes.length)}:{})},...(bytes?{body:bytes}:{})});
 const bytes=new Uint8Array(32).fill(1);assert.equal((await file.fetch(req('part-upload',0,bytes,'bad'))).status,403);const pair=await Promise.all([file.fetch(req('part-upload',0,bytes)),file.fetch(req('part-upload',0,bytes))]);assert.deepEqual(pair.map(r=>r.status),[200,200]);assert.equal(objects.size,1);assert.equal((await file.fetch(req('part-upload',0,new Uint8Array(32).fill(2)))).status,409);assert.equal((await file.fetch(req('complete',null))).status,409);assert.equal((await file.fetch(req('part-download',0))).status,404);
 file=new FileObject(state,env);assert.equal(Object.keys((await(await file.fetch(req('status',null))).json()).parts).length,1);assert.equal((await file.fetch(req('part-upload',1,bytes))).status,200);assert.equal((await file.fetch(req('complete',null))).status,200);assert.equal((await file.fetch(req('part-download',0))).status,200);assert.equal((await file.fetch(req('complete',null))).status,200);const saved=await storage.get('file');await storage.put('file',{...saved,expires:Date.now()-1});assert.equal((await file.fetch(req('part-download',0))).status,404);await file.alarm();assert.equal(objects.size,0);assert.equal(storage.values.size,0);
});

test('signed group roles reject forgery, forks, rollback and unauthorized changes',async()=>{
 const {initialRoles,roleDigest,roleMessage,applyRoleChange,verifyRoleHistory,canRemoveMember}=await import('../src/shared/group-roles.js');
 const A=newPrivateKey(),B=newPrivateKey(),C=newPrivateKey(),a=accountOf(A).address,b=accountOf(B).address,c=accountOf(C).address,host='localhost',room='a'.repeat(64);
 const start=initialRoles(a),change=(state,action,target)=>({action,target,version:state.version,previous:roleDigest(state),id:randomId(),ts:Date.now()});
 const grant=change(start,'grant',b),admin=applyRoleChange(start,a,grant),entry={change:grant,sig:signPersonal(roleMessage(host,room,grant),A)},history={genesis:a,changes:[entry]};
 assert.deepEqual(verifyRoleHistory(history,host,room,start),admin);
 assert.equal(canRemoveMember(admin,b,c),true);assert.equal(canRemoveMember(admin,b,a),false);assert.equal(canRemoveMember(admin,a,b),false);assert.equal(canRemoveMember(admin,c,b),false);
 assert.throws(()=>applyRoleChange(admin,b,change(admin,'transfer',b)),/Only/);
 assert.throws(()=>applyRoleChange(admin,a,grant),/changed/);
 assert.throws(()=>verifyRoleHistory(history,host,'b'.repeat(64)),/Only/);
 assert.throws(()=>verifyRoleHistory({genesis:a,changes:[]},host,room,admin),/saved state/);
 const forged=structuredClone(history);forged.changes[0].change.target=c;assert.throws(()=>verifyRoleHistory(forged,host,room));
 const fork=applyRoleChange(start,a,change(start,'grant',c));assert.throws(()=>verifyRoleHistory(history,host,room,fork),/saved state/);
 const transfer=change(admin,'transfer',b),next=applyRoleChange(admin,a,transfer);history.changes.push({change:transfer,sig:signPersonal(roleMessage(host,room,transfer),A)});
 assert.deepEqual(verifyRoleHistory(history,host,room,admin),next);assert.equal(next.owner,b);assert.deepEqual(next.admins,[]);
 assert.throws(()=>applyRoleChange(next,a,change(next,'grant',c)),/Only/);
});

test('group roles serialize concurrent versions and persist across Channel reconstruction',async()=>{
 const {Channel}=await import('../src/worker.js');const {initialRoles,roleDigest,roleMessage}=await import('../src/shared/group-roles.js');
 const keys=[newPrivateKey(),newPrivateKey(),newPrivateKey()],addresses=keys.map(k=>accountOf(k).address),[a,b,c]=addresses,storage=new Storage(),room='c'.repeat(64),host='localhost';
 const frames=[],sockets=addresses.map(address=>{let attachment={address,channel:'room:'+room,host,hello:{session:randomId()},tokens:64,at:Date.now()};return{deserializeAttachment:()=>attachment,serializeAttachment:v=>attachment=v,send:raw=>frames.push({address,...JSON.parse(raw)}),close:()=>{}};});
 const state={storage,getWebSockets:()=>sockets};let channel=new Channel(state,{});
 await storage.put('config',{kind:'room',owner:a,banned:[],revision:1,offline:false});
 const base=initialRoles(a),make=(action,target,roles=base)=>({action,target,version:roles.version,previous:roleDigest(roles),id:randomId(),ts:Date.now()});
 const request=async(index,change)=>{const id=randomId();await channel.webSocketMessage(sockets[index],JSON.stringify({t:'service',op:'group_roles',id,change,sig:signPersonal(roleMessage(host,room,change),keys[index])}));return frames.find(f=>f.t==='service'&&f.id===id);};
 assert.match((await request(1,make('grant',c))).error,/Only/);
 const concurrent=await Promise.all([request(0,make('grant',b)),request(0,make('grant',c))]);assert.equal(concurrent.filter(r=>r.result).length,1);assert.match(concurrent[1].error,/changed/);
 channel=new Channel(state,{});const saved=await storage.get('config');assert.deepEqual(saved.roles.admins,[b]);assert.equal(saved.roleHistory.changes.length,1);
 const transfer=make('transfer',b,saved.roles);assert.ok((await request(0,transfer)).result);assert.ok((await request(0,transfer)).error);
 const after=await storage.get('config');assert.equal(after.owner,b);assert.equal(after.roleHistory.changes.length,2);
 assert.match((await request(0,make('grant',c,after.roles))).error,/Only/);
 assert.ok((await request(1,make('grant',c,after.roles))).result);
 const kick=async(index,target)=>{const m=sockets[index].deserializeAttachment(),packet={v:2,t:'packet',id:randomId(),sid:m.hello.session,from:m.address,to:null,kind:'control',header:{action:'kick',target},iv:'A'.repeat(16),ct:'AAAA',ts:Date.now()};packet.sig=signPersonal(packetMessage(host,room,packet),keys[index]);await channel.webSocketMessage(sockets[index],JSON.stringify(packet));};
 await kick(2,b);assert.deepEqual((await storage.get('config')).banned,[]);
 await kick(0,c);assert.deepEqual((await storage.get('config')).banned,[]);
 await kick(2,a);assert.deepEqual((await storage.get('config')).banned,[a]);

});

test('admission proofs bind managers, role epochs, policy versions and saved state',async()=>{
 const {initialRoles,roleDigest,roleMessage}=await import('../src/shared/group-roles.js');
 const {initialAdmission,admissionDigest,admissionMessage,applyAdmissionChange,verifyAdmissionHistory,admitted}=await import('../src/shared/group-admission.js');
 const A=newPrivateKey(),B=newPrivateKey(),C=newPrivateKey(),a=accountOf(A).address,b=accountOf(B).address,c=accountOf(C).address,host='localhost',room='d'.repeat(64),base=initialAdmission(a,'approval'),roles=initialRoles(a),rh={genesis:a,changes:[]};
 const make=(state,action,target,rs=roles)=>({action,target,mode:null,members:[],version:state.version,previous:admissionDigest(state),roleVersion:rs.version,id:randomId(),ts:Date.now()});
 const change=make(base,'approve',b),next=applyAdmissionChange(base,roles,a,change),history={mode:'approval',changes:[{change,sig:signPersonal(admissionMessage(host,room,change),A)}]};
 assert.equal(admitted(base,roles,b),false);assert.equal(admitted(next,roles,b),true);assert.equal(admitted(next,roles,c),false);
 assert.deepEqual(verifyAdmissionHistory(history,rh,host,room,base),next);
 assert.throws(()=>applyAdmissionChange(base,roles,b,change),/permission/);assert.throws(()=>applyAdmissionChange(next,roles,a,change),/changed/);
 assert.throws(()=>verifyAdmissionHistory({mode:'approval',changes:[]},rh,host,room,next),/saved state/);
 assert.throws(()=>verifyAdmissionHistory(history,rh,host,'f'.repeat(64)),/permission/);
 const altered=structuredClone(history);altered.changes[0].change.target=c;assert.throws(()=>verifyAdmissionHistory(altered,rh,host,room));
 const grant={action:'grant',target:b,version:0,previous:roleDigest(roles),id:randomId(),ts:Date.now()};rh.changes.push({change:grant,sig:signPersonal(roleMessage(host,room,grant),A)});
 const adminRoles={version:1,owner:a,admins:[b]},approve=make(next,'approve',c,adminRoles);history.changes.push({change:approve,sig:signPersonal(admissionMessage(host,room,approve),B)});
 assert.equal(verifyAdmissionHistory(history,rh,host,room,next).approved.includes(c),true);
 const revoke={action:'revoke',target:b,version:1,previous:roleDigest(adminRoles),id:randomId(),ts:Date.now()};rh.changes.push({change:revoke,sig:signPersonal(roleMessage(host,room,revoke),A)});
 const current={version:2,owner:a,admins:[]};assert.throws(()=>applyAdmissionChange(next,current,b,{...approve,roleVersion:2}),/permission/);
 assert.equal(verifyAdmissionHistory(history,rh,host,room,next).approved.includes(c),true); // Historic authorization remains valid.
});

test('approval gate isolates authenticated applicants and persists atomic decisions',async()=>{
 const {Channel}=await import('../src/worker.js');const {loginMessage,helloMessage}=await import('../src/shared/protocol.js');
 const {initialRoles}=await import('../src/shared/group-roles.js');const {initialAdmission,admissionDigest,admissionMessage}=await import('../src/shared/group-admission.js');
 const {keypair}=await import('../src/client/crypto.js');const A=newPrivateKey(),B=newPrivateKey(),C=newPrivateKey(),a=accountOf(A).address,b=accountOf(B).address,c=accountOf(C).address,room='e'.repeat(64),host='localhost',storage=new Storage(),frames=[];
 const socket=(key,authenticated=false)=>{const address=accountOf(key).address,hello={kind:'room',session:randomId(),epk:keypair().pub,offline:true,maxMembers:8,peers:[]};let m={host,channel:'room:'+room,nonce:'a'.repeat(64),since:Date.now(),address:authenticated?address:null,tokens:64,at:Date.now(),...(authenticated?{hello,...accountOf(key)}:{})};const ws={hello,deserializeAttachment:()=>m,serializeAttachment:v=>m=v,send:raw=>frames.push({recipient:address,...JSON.parse(raw)}),close:()=>{ws.closed=true;}};return ws;};
 const owner=socket(A,true),applicant=socket(B),stranger=socket(C,true),sockets=[owner,applicant,stranger],state={storage,getWebSockets:()=>sockets.filter(s=>!s.closed)};let channel=new Channel(state,{});
 await storage.put('config',{kind:'room',owner:a,banned:[],revision:1,offline:true,maxMembers:8,admission:initialAdmission(a,'approval'),admissionHistory:{mode:'approval',changes:[]}});
 const authenticate=async(ws,key)=>{const m=ws.deserializeAttachment();await channel.webSocketMessage(ws,JSON.stringify({t:'auth',address:accountOf(key).address,hello:ws.hello,helloSig:signPersonal(helloMessage(host,m.channel,ws.hello),key),sig:signPersonal(loginMessage(host,m.channel,m.nonce,ws.hello),key)}));};
 await authenticate(applicant,B);assert.equal(applicant.deserializeAttachment().address,null);assert.ok(await storage.get('join-request:'+b));assert.equal((await channel.members()).some(m=>m.address===b),false);assert.equal(frames.some(f=>f.recipient===b&&['ready','join','history','packet'].includes(f.t)),false);assert.equal(await storage.get('member:'+b),undefined);
 const request=async(ws,key,op,extra={})=>{const id=randomId();await channel.webSocketMessage(ws,JSON.stringify({t:'service',op,id,...extra}));return frames.find(f=>f.id===id&&f.t==='service');};
 assert.match((await request(stranger,C,'group_admission_get')).error,/permission/);
 const base=initialAdmission(a,'approval'),change={action:'approve',target:b,mode:null,members:[],version:0,previous:admissionDigest(base),roleVersion:0,id:randomId(),ts:Date.now()},sig=signPersonal(admissionMessage(host,room,change),A);
 const results=await Promise.all([request(owner,A,'group_admission',{change,sig}),request(owner,A,'group_admission',{change,sig})]);assert.equal(results.filter(x=>x.result).length,1);assert.match(results[1].error,/changed/);assert.equal(await storage.get('join-request:'+b),undefined);
 channel=new Channel(state,{});assert.equal((await storage.get('config')).admission.approved.includes(b),true);
 const retry=socket(B);sockets.push(retry);await authenticate(retry,B);assert.equal(retry.deserializeAttachment().address,b);assert.ok(frames.some(f=>f.recipient===b&&f.t==='ready'));
 // A ban wins over a previously signed approval.
 const config=await storage.get('config');config.banned.push(b);await storage.put('config',config);const banned=socket(B);sockets.push(banned);await authenticate(banned,B);assert.equal(banned.deserializeAttachment().address,null);
 // Expired requests are unavailable and are purged by the alarm.
 await storage.put('join-request:'+c,{address:c,expires:Date.now()-1});const after=config.admission,expired={...change,target:c,version:after.version,previous:admissionDigest(after),id:randomId()};assert.match((await request(owner,A,'group_admission',{change:expired,sig:signPersonal(admissionMessage(host,room,expired),A)})).error,/expired/);
 await channel.alarm();assert.equal(await storage.get('join-request:'+c),undefined);
 await storage.put('join-request:'+c,{address:c,expires:Date.now()+60000});
 const reject={...expired,action:'reject',id:randomId()};assert.ok((await request(owner,A,'group_admission',{change:reject,sig:signPersonal(admissionMessage(host,room,reject),A)})).result);
 assert.equal(await storage.get('join-request:'+c),undefined);assert.ok((await storage.get('join-denied:'+c)).expires>Date.now());
 const declined=socket(C);sockets.push(declined);await authenticate(declined,C);assert.equal(declined.deserializeAttachment().address,null);assert.ok(frames.some(f=>f.recipient===c&&f.error==='Join request declined; try again later'));
 // A signed invitation works without a pending request and survives a server restart.
 const E=newPrivateKey(),ee=accountOf(E).address,current=(await storage.get('config')).admission;
 const invite={...change,action:'invite',target:ee,version:current.version,previous:admissionDigest(current),id:randomId(),ts:Date.now()};
 assert.match((await request(stranger,C,'group_admission',{change:invite,sig:signPersonal(admissionMessage(host,room,invite),C)})).error,/permission/);
 assert.ok((await request(owner,A,'group_admission',{change:invite,sig:signPersonal(admissionMessage(host,room,invite),A)})).result);
 channel=new Channel(state,{});const invited=socket(E);sockets.push(invited);await authenticate(invited,E);assert.equal(invited.deserializeAttachment().address,ee);
 // Revocation never evicts an active or retained offline member.
 const revState=(await storage.get('config')).admission,revoke={...invite,action:'revoke',version:revState.version,previous:admissionDigest(revState),id:randomId()};
 const revokeRequest=()=>request(owner,A,'group_admission',{change:revoke,sig:signPersonal(admissionMessage(host,room,revoke),A)});
 assert.match((await revokeRequest()).error,/is a member/);invited.closed=true;
 assert.match((await revokeRequest()).error,/is a member/);
 await storage.delete('member:'+ee);assert.ok((await revokeRequest()).result);
 channel=new Channel(state,{});const revoked=socket(E);sockets.push(revoked);await authenticate(revoked,E);assert.equal(revoked.deserializeAttachment().address,null);
 assert.ok(await storage.get('join-request:'+ee));
 const afterInvite=(await storage.get('config')).admission,blockedInvite={...invite,target:b,version:afterInvite.version,previous:admissionDigest(afterInvite),id:randomId()};
 assert.ok((await request(owner,A,'group_admission',{change:blockedInvite,sig:signPersonal(admissionMessage(host,room,blockedInvite),A)})).error);
 const switchState=(await storage.get('config')).admission,modeChange={...invite,action:'mode',target:null,mode:'invite',members:(await channel.members()).map(m=>m.address),version:switchState.version,previous:admissionDigest(switchState),id:randomId()};
 assert.ok((await request(owner,A,'group_admission',{change:modeChange,sig:signPersonal(admissionMessage(host,room,modeChange),A)})).result);
 assert.equal((await storage.list({prefix:'join-request:'})).size,0);
 const deniedInvite=socket(E);sockets.push(deniedInvite);await authenticate(deniedInvite,E);assert.equal(deniedInvite.deserializeAttachment().address,null);assert.equal(await storage.get('join-request:'+ee),undefined);assert.ok(frames.some(f=>f.recipient===ee&&f.error==='This group requires an invitation'));
 const only=(await storage.get('config')).admission,open={...modeChange,mode:'approval',version:only.version,previous:admissionDigest(only),id:randomId()};assert.ok((await request(owner,A,'group_admission',{change:open,sig:signPersonal(admissionMessage(host,room,open),A)})).result);
 for(let i=0;i<32;i++)await storage.put('join-request:slot'+i,{address:'slot'+i,expires:Date.now()+60000});
 const D=newPrivateKey(),full=socket(D);sockets.push(full);await authenticate(full,D);assert.equal(full.deserializeAttachment().address,null);assert.ok(frames.some(f=>f.recipient===accountOf(D).address&&f.error==='Group request queue full'));

});

test('AI search pages matching retained messages and applies strict scoped filters',async()=>{
 const a=accountOf(newPrivateKey()).address,b=accountOf(newPrivateKey()).address,now=Date.now();
 const rows=[
 {id:'old',from:a,type:'text',text:'needle expired',ts:now-2*86400000},
 {id:'one',from:a,type:'text',text:'Needle first',ts:now-5000},
 {id:'two',from:b,type:'text',text:'needle other sender',ts:now-4000},
 {id:'three',from:a,type:'file',name:'needle.txt',size:5,key:'SECRET',fileId:'SECRET',ts:now-3000},
 {id:'four',from:a,type:'text',text:'needle edited',edited:true,ts:now-2000},
 {id:'five',from:a,type:'text',text:'needle retracted',retracted:true,ts:now-1000}];
 const c={id:'room:allowed',history:true,retention:1,msgs:rows},sdk=new ChatAgentSDK({account:()=>a,conversations:()=>new Map([[c.id,c]]),persist:async()=>{},changed:()=>{}});
 sdk.authorize({conversationIds:[c.id],scopes:['messages:read']});const args={conversationId:c.id,query:' NEEDLE ',limit:2};
 const page=await sdk.execute('search_messages',args);assert.deepEqual(page.messages.map(m=>m.id),['three','four']);assert.equal(page.nextCursor,'three');assert.equal(page.contentTrust,'untrusted');assert.equal(page.messages[1].edited,true);assert.ok(!JSON.stringify(page).includes('SECRET'));
 rows.push({id:'new',from:a,type:'text',text:'needle new',ts:now});
 const older=await sdk.execute('search_messages',{...args,before:page.nextCursor});assert.deepEqual(older.messages.map(m=>m.id),['one','two']);assert.equal(older.nextCursor,null);
 const filtered=await sdk.execute('search_messages',{...args,from:a.toLowerCase(),messageType:'text',since:now-5000,until:now-2000});assert.deepEqual(filtered.messages.map(m=>m.id),['one','four']);
 assert.deepEqual((await sdk.execute('search_messages',{...args,messageType:'file'})).messages.map(m=>m.id),['three']);
 await assert.rejects(sdk.execute('search_messages',{...args,before:'missing'}),/Cursor/);
 await assert.rejects(sdk.execute('search_messages',{...args,before:'three',messageType:'text'}),/Cursor/);
 await assert.rejects(sdk.execute('search_messages',{...args,since:now,until:0}),/time range/);
 await assert.rejects(sdk.execute('search_messages',{...args,query:'   '}),/empty/);
 for(const extra of [{messageType:'key'},{since:-1},{until:1.5},{from:'anyone'},{unexpected:true}])assert.throws(()=>validateTool('search_messages',{...args,...extra}),/Invalid/);
 await assert.rejects(sdk.execute('search_messages',{...args,conversationId:'room:other'}),/authorized/);
 const read=await sdk.execute('read_messages',{conversationId:c.id});assert.equal(read.messages.find(m=>m.id==='five').retracted,true);assert.equal(read.messages.find(m=>m.id==='five').text,undefined);
 sdk.revoke();await assert.rejects(sdk.execute('search_messages',args),/revoked/);
});

 test('address invitations are signed, scoped and cannot be replayed',async()=>{
 const {initialAdmission,applyAdmissionChange,admissionDigest,admissionMessage,verifyAdmissionHistory,admitted}=await import('../src/shared/group-admission.js');
 const {initialRoles}=await import('../src/shared/group-roles.js');
 const A=newPrivateKey(),B=newPrivateKey(),a=accountOf(A).address,b=accountOf(B).address,roles=initialRoles(a),base=initialAdmission(a,'approval');
 const change={action:'invite',target:b,mode:null,members:[],version:0,previous:admissionDigest(base),roleVersion:0,id:randomId(),ts:Date.now()};
 const next=applyAdmissionChange(base,roles,a,change),history={mode:'approval',changes:[{change,sig:signPersonal(admissionMessage('localhost','room',change),A)}]};
 assert.equal(admitted(next,roles,b),true);assert.deepEqual(verifyAdmissionHistory(history,{genesis:a,changes:[]},'localhost','room'),next);
 assert.throws(()=>verifyAdmissionHistory(history,{genesis:a,changes:[]},'localhost','other'));
 assert.throws(()=>applyAdmissionChange(base,roles,b,change),/permission/);
 assert.throws(()=>applyAdmissionChange(next,roles,a,change),/changed/);
 assert.throws(()=>applyAdmissionChange(next,roles,a,{...change,version:1,previous:admissionDigest(next)}),/already approved/);
 const revoke={...change,action:'revoke',version:1,previous:admissionDigest(next),id:randomId()},revoked=applyAdmissionChange(next,roles,a,revoke);
 assert.equal(admitted(revoked,roles,b),false);history.changes.push({change:revoke,sig:signPersonal(admissionMessage('localhost','room',revoke),A)});
 assert.deepEqual(verifyAdmissionHistory(history,{genesis:a,changes:[]},'localhost','room',next),revoked);
 assert.throws(()=>verifyAdmissionHistory({...history,changes:history.changes.slice(0,1)},{genesis:a,changes:[]},'localhost','room',revoked),/saved state/);
 assert.throws(()=>applyAdmissionChange(next,roles,a,{...revoke,target:a}),/cannot be revoked/);
 assert.throws(()=>applyAdmissionChange(revoked,roles,a,revoke),/changed/);

 });

test('invite-only policy preserves approved identities and verifies signed transitions',async()=>{
 const {initialAdmission,applyAdmissionChange,admissionDigest,admissionMessage,verifyAdmissionHistory,admitted}=await import('../src/shared/group-admission.js');const {initialRoles}=await import('../src/shared/group-roles.js');
 const A=newPrivateKey(),a=accountOf(A).address,b=accountOf(newPrivateKey()).address,roles=initialRoles(a),base=initialAdmission(a);
 const change={action:'mode',target:null,mode:'invite',members:[a],version:0,previous:admissionDigest(base),roleVersion:0,id:randomId(),ts:Date.now()},next=applyAdmissionChange(base,roles,a,change);
 assert.equal(admitted(next,roles,b),false);assert.equal(admitted(next,roles,a),true);
 const history={mode:'open',changes:[{change,sig:signPersonal(admissionMessage('localhost','room',change),A)}]};assert.deepEqual(verifyAdmissionHistory(history,{genesis:a,changes:[]},'localhost','room'),next);
 const action={...change,action:'approve',target:b,mode:null,members:[],version:1,previous:admissionDigest(next)};assert.throws(()=>applyAdmissionChange(next,roles,a,action),/Invalid/);assert.equal(admitted(applyAdmissionChange(next,roles,a,{...action,action:'invite'}),roles,b),true);
 assert.throws(()=>applyAdmissionChange(base,{...roles,admins:[b]},b,change),/Only the group owner/);
});

test('lossless approval history supports 128 signed changes, rejects tampering and stays bounded',async()=>{
 const {encodeAdmissionHistory,decodeAdmissionHistory,MAX_ADMISSION_CHANGES}=await import('../src/shared/admission-codec.js');
 const {initialAdmission,applyAdmissionChange,admissionDigest,admissionMessage,verifyAdmissionHistory}=await import('../src/shared/group-admission.js');
 const {initialRoles,applyRoleChange,roleDigest,roleMessage}=await import('../src/shared/group-roles.js');
 const A=newPrivateKey(),a=accountOf(A).address,members=[a,...Array.from({length:31},()=>accountOf(newPrivateKey()).address)],b=members[1],host='localhost',room='capacity';let roles=initialRoles(a);const rh={genesis:a,changes:[]};
 for(let i=0;i<64;i++){const change={action:i%2?'revoke':'grant',target:b,version:roles.version,previous:roleDigest(roles),id:randomId(),ts:Date.now()};rh.changes.push({change,sig:signPersonal(roleMessage(host,room,change),A)});roles=applyRoleChange(roles,a,change);}
 let state=initialAdmission(a),pinned;const history={mode:'open',changes:[]};
 for(let i=0;i<MAX_ADMISSION_CHANGES;i++){const change={action:'mode',target:null,mode:i%2?'invite':'approval',members,version:state.version,previous:admissionDigest(state),roleVersion:roles.version,id:randomId(),ts:Date.now()};history.changes.push({change,sig:signPersonal(admissionMessage(host,room,change),A)});state=applyAdmissionChange(state,roles,a,change);if(i===31)pinned=structuredClone(state);}
 const packed=encodeAdmissionHistory(history);assert.deepEqual(decodeAdmissionHistory(packed),history);assert.deepEqual(verifyAdmissionHistory(packed,rh,host,room,pinned),state);assert.deepEqual(verifyAdmissionHistory(history,rh,host,room,pinned),state);
 const bytes=value=>new TextEncoder().encode(JSON.stringify(value)).length;assert.ok(bytes(packed)<bytes(history)/2);assert.ok(bytes({admission:state,admissionHistory:packed,roleHistory:rh,roles})<120*1024);
 const bad=structuredClone(packed);bad.addresses[1]=accountOf(newPrivateKey()).address;assert.throws(()=>verifyAdmissionHistory(bad,rh,host,room,pinned));
 const invalid=structuredClone(packed);invalid.changes[0][3][0]=4096;assert.throws(()=>decodeAdmissionHistory(invalid),/index/);
 assert.throws(()=>decodeAdmissionHistory({...packed,format:'other'}),/compressed/);assert.throws(()=>decodeAdmissionHistory({...packed,changes:[...packed.changes,packed.changes[0]]}),/compressed/);
 assert.throws(()=>verifyAdmissionHistory({...packed,changes:packed.changes.slice(0,31)},rh,host,room,pinned),/saved state/);
 const last=history.changes.at(-1).change;assert.throws(()=>applyAdmissionChange(state,roles,a,{...last,version:state.version,previous:admissionDigest(state)}),/limit/);
});

test('video preview inspects bounded containers rather than filenames',async()=>{
 const {videoType,canPreviewVideo}=await import('../src/client/video-preview.js');
 const webm=new Uint8Array(await readFile(new URL('./fixtures/preview.webm',import.meta.url)));assert.equal(videoType(webm),'video/webm');
 const mp4=new Uint8Array(24);new DataView(mp4.buffer).setUint32(0,24);mp4.set(new TextEncoder().encode('ftypisom'),4);mp4.set(new TextEncoder().encode('mp42'),16);assert.equal(videoType(mp4),'video/mp4');
 assert.throws(()=>videoType(new TextEncoder().encode('<svg onload="alert(1)"></svg>')),/MP4 and WebM/);assert.throws(()=>videoType(webm.slice(0,8)),/Invalid/);
 new DataView(mp4.buffer).setUint32(0,5000);assert.throws(()=>videoType(mp4),/Invalid/);
 assert.equal(canPreviewVideo({name:'clip.WEBM'}),true);assert.equal(canPreviewVideo({name:'clip.html',mime:'text/html'}),false);
 const malformed=webm.slice();malformed[4]=0;assert.throws(()=>videoType(malformed),/Invalid/);
});

test('release health tolerates bounded propagation but never hides invalid production config',async()=>{
 const {waitForRelease}=await import('../scripts/release-health.mjs');const base={version:2,local:false,release:'old',deployment:'deployment'};let calls=0,waits=0;
 const fetchImpl=async(url,options)=>{assert.equal(options.cache,'no-store');assert.ok(options.signal);return Response.json({...base,release:++calls===3?'new':'old'});};
 assert.equal((await waitForRelease('https://example.test','new',{fetchImpl,sleep:async()=>{waits++;}})).release,'new');assert.equal(calls,3);assert.equal(waits,2);
 calls=0;await assert.rejects(waitForRelease('https://example.test','new',{fetchImpl:async()=>{calls++;return Response.json(base);},sleep:async()=>{},attempts:2}),/did not converge/);assert.equal(calls,2);
 for(const reply of [()=>new Response('',{status:403}),()=>Response.json({...base,local:true}),()=>Response.json({...base,version:1}),()=>Response.json({...base,deployment:''}),()=>new Response('invalid')]){calls=0;await assert.rejects(waitForRelease('https://example.test','new',{fetchImpl:async()=>{calls++;return reply();},sleep:async()=>{throw new Error('Must not retry');}}));assert.equal(calls,1);}
 await assert.rejects(waitForRelease('https://example.test','new',{attempts:7}),/bounds/);
});

test('CI dependency retries recover once but remain fatal after two failures',async()=>{
 const {spawnSync}=await import('node:child_process');const directory=await mkdtemp(join(tmpdir(),'keychat-ci-deps-'));const count=join(directory,'count');
 try{
 await writeFile(join(directory,'timeout'),`#!/usr/bin/env bash
set -eu
count=0
if [ -f "$COUNT_FILE" ]; then count=$(cat "$COUNT_FILE"); fi
count=$((count+1))
printf '%s' "$count" > "$COUNT_FILE"
if [ "$*" != '--signal=TERM --kill-after=10s 180s npx playwright install-deps chromium' ]; then exit 99; fi
if [ "$SCENARIO" = recover ] && [ "$count" -eq 2 ]; then exit 0; fi
exit 42
`,{mode:0o755});
 await writeFile(join(directory,'sleep'),'#!/usr/bin/env bash\nexit 0\n',{mode:0o755});
 for(const [scenario,status]of [['recover',0],['fail',1]]){await writeFile(count,'0');const run=spawnSync('bash',[new URL('../scripts/ci-browser-deps.sh',import.meta.url).pathname],{env:{...process.env,PATH:directory+':'+process.env.PATH,COUNT_FILE:count,SCENARIO:scenario},encoding:'utf8',timeout:10000});assert.equal(run.status,status,run.stderr);assert.equal(await readFile(count,'utf8'),'2');if(status)assert.match(run.stdout,/::error::/);else assert.doesNotMatch(run.stdout,/::error::/);}
 }finally{await rm(directory,{recursive:true,force:true});}
});
