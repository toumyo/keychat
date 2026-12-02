import test from 'node:test';
import assert from 'node:assert/strict';
import { roomSecrets, encrypt, decrypt, random, keypair, pairKey, randomId, safetyCode, accountOf, newPrivateKey, pad, unpad } from '../src/client/crypto.js';
import { DoubleRatchet, SenderChain } from '../src/client/ratchet.js';
import { canonical, fresh, LIMITS } from '../src/shared/protocol.js';
import { createVault, unlockVault, saveState, loadState } from '../src/client/vault.js';
import { Channel } from '../src/worker.js';
import { FileObject, validPushEndpoint, turnstile } from '../src/server-services.js';
const mem = new Map(); globalThis.localStorage = { getItem:k=>mem.get(k) ?? null,setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k) };
test('room discovery and authentication secrets use independent slow derivations',async()=>{
 const a = await roomSecrets('Room','password-12345'), b = await roomSecrets('Room','password-12345'), c = await roomSecrets('Room','password-54321');
 assert.equal(a.roomId,b.roomId); assert.deepEqual(a.root,b.root); assert.notEqual(a.roomId,c.roomId); assert.notEqual(a.roomId,Buffer.from(a.root).toString('hex'));
 await assert.rejects(roomSecrets('Room','short')); assert.notEqual((await roomSecrets('Other','password-12345')).roomId,a.roomId);
});
test('padding hides lengths within 256-byte buckets and AAD prevents transplant',async()=>{
 const key = random(32), a = await encrypt(key,'a','room'),b = await encrypt(key,'hello world','room'); assert.equal(a.ct.length,b.ct.length);
 assert.equal(await decrypt(key,a.iv,a.ct,'room'),'a'); await assert.rejects(decrypt(key,a.iv,a.ct,'other'));
 const bad = a.ct.slice(0,10)+(a.ct[10] === 'A' ? 'B' : 'A')+a.ct.slice(11); await assert.rejects(decrypt(key,a.iv,bad,'room'));
 assert.equal(unpad(pad('日本語🙂')),'日本語🙂'); const p = pad('a'); p[p.length-1] = 1; assert.throws(()=>unpad(p));
});
function ratchets() { const alice = {...keypair(),session:randomId()}, bob = {...keypair(),session:randomId()}; const a = pairKey(alice,{epk:bob.pub,session:bob.session},'r'),b = pairKey(bob,{epk:alice.pub,session:alice.session},'r'); assert.deepEqual(a,b); return [new DoubleRatchet(a,alice,bob.pub,true),new DoubleRatchet(b,bob,alice.pub,false)]; }
test('double ratchet handles bilateral DH changes, out-of-order messages, restored state and replay',async()=>{
 let [a,b] = ratchets(); const first = await a.send('first','context'); assert.equal(await b.receive(first,'context'),'first');
 const reply = await b.send('reply','context'); assert.equal(await a.receive(reply,'context'),'reply');
 const x = await a.send('x','context'), y = await a.send('y','context'); assert.equal(await b.receive(y,'context'),'y'); assert.equal(await b.receive(x,'context'),'x'); await assert.rejects(b.receive(x,'context'));
 a = DoubleRatchet.restore(a.export()); b = DoubleRatchet.restore(b.export()); const next = await b.send('restored','context'); assert.equal(await a.receive(next,'context'),'restored');
 for (let n=0;n<5;n++) { assert.equal(await b.receive(await a.send('a'+n,'context'),'context'),'a'+n); assert.equal(await a.receive(await b.send('b'+n,'context'),'context'),'b'+n); }
});
test('forged and over-gap ratchet packets cannot advance state',async()=>{
 const [a,b] = ratchets(),m = await a.send('secret','ctx'),before = b.export();
 await assert.rejects(b.receive({...m,ct:m.ct.slice(0,-4)+'AAAA'},'ctx')); assert.deepEqual(b.export(),before);
 await assert.rejects(b.receive({...m,header:{...m.header,n:LIMITS.maxSkip+1}},'ctx')); assert.deepEqual(b.export(),before);
 assert.equal(await b.receive(m,'ctx'),'secret'); await assert.rejects(decrypt(b.rk,m.iv,m.ct,'ctx'+canonical(m.header)));
});
test('sender chains support skipped keys; removed holders cannot decrypt a new epoch',async()=>{
 const key = random(32),a = new SenderChain(key.slice(),'one'),b = new SenderChain(key.slice(),'one');
 const first = await a.send('one','ctx'),second = await a.send('two','ctx'); assert.equal(await b.receive(second,'ctx'),'two'); assert.equal(await b.receive(first,'ctx'),'one'); await assert.rejects(b.receive(first,'ctx'));
 const freshChain = new SenderChain(random(32),'two'),next = await freshChain.send('after removal','ctx'); await assert.rejects(b.receive(next,'ctx'));
});
test('password vault and local session state contain no plaintext private key',async()=>{
 mem.clear(); const priv = newPrivateKey(),key = await createVault(priv,'password','correct-password-123');
 assert.ok(!JSON.stringify([...mem]).includes(priv)); await assert.rejects(unlockVault('incorrect-password-123'));
 const result = await unlockVault('correct-password-123'); assert.equal(result.priv,priv);
 await saveState(key,{secret:'ratchet-secret',aliases:{test:'friend'}}); assert.ok(!JSON.stringify([...mem]).includes('ratchet-secret'));
 assert.equal((await loadState(result.key)).secret,'ratchet-secret');
});
test('safety numbers are symmetric and bind both identities; timestamps are strict',()=>{
 const a = accountOf(newPrivateKey()).pubkey,b = accountOf(newPrivateKey()).pubkey,c = accountOf(newPrivateKey()).pubkey;
 assert.equal(safetyCode(a,b),safetyCode(b,a)); assert.notEqual(safetyCode(a,b),safetyCode(a,c)); assert.match(safetyCode(a,b),/^\d{5}( \d{5}){5}$/);
 assert.ok(fresh(1000,1000+120000)); assert.ok(!fresh(1000,1000+120001)); assert.ok(!fresh('1000',1000));
});
class Storage {
 constructor(entries) { this.map = new Map(entries); this.next = null; }
 async get(k) { return this.map.get(k); } async put(k,v) { if (typeof k === 'object') for (const [a,b] of Object.entries(k)) this.map.set(a,b); else this.map.set(k,v); }
 async list() { return new Map(this.map); } async delete(k) { this.map.delete(k); } async deleteAll() { this.map.clear(); }
 async setAlarm(n) { this.next = n; } async getAlarm() { return this.next; }
}
test('alarms purge expired ciphertext, replay markers, members and R2 objects',async()=>{
 const now = Date.now(),storage = new Storage([['msg:1',{expires:now-1,packet:{ct:'secret ciphertext'}}],['replay:old',now-1],['member:old',{expires:now-1,address:'old'}],['msg:2',{expires:now+5000}],['config',{offline:true}]]);
 const channel = new Channel({storage,getWebSockets:()=>[]},{}); await channel.alarm(); assert.ok(!storage.map.has('msg:1')); assert.ok(!storage.map.has('replay:old')); assert.ok(!storage.map.has('member:old')); assert.ok(storage.map.has('msg:2')); assert.ok(storage.map.has('config')); assert.equal(storage.next,now+5000);
 const fs = new Storage([['file',{id:'cipher',expires:now-1}]]),removed=[]; await new FileObject({storage:fs},{FILES_BUCKET:{delete:async k=>removed.push(k)}}).alarm(); assert.deepEqual(removed,['cipher']); assert.equal(fs.map.size,0);
});
test('push endpoint allowlist and production Turnstile fail closed',async()=>{
 for (const url of ['http://fcm.googleapis.com/a','https://localhost/a','https://fcm.googleapis.com.evil.test/a','https://fcm.googleapis.com:8443/a','https://user:pass@fcm.googleapis.com/a']) assert.ok(!validPushEndpoint(url));
 assert.ok(validPushEndpoint('https://fcm.googleapis.com/fcm/send/id'));
 assert.equal(await turnstile(new Request('https://chat.toumyou.com'),{LOCAL_DEV:'true'},'','room'),false);
});

test('wallet signature derives an origin-bound dedicated identity and rejects another signer',async()=>{
 const { walletLogin } = await import('../src/client/wallet.js');
 const { signPersonal } = await import('../src/shared/eth.js');
 const original=globalThis.location, key=newPrivateKey(), address=accountOf(key).address;
 let wrong=false;const provider={request:async({method,params})=>method==='eth_requestAccounts'?[address]:signPersonal(Buffer.from(params[0].slice(2),'hex').toString(),wrong?newPrivateKey():key)};
 try{globalThis.location={origin:'https://chat.example'};const a=await walletLogin(provider),b=await walletLogin(provider);assert.equal(a.priv,b.priv);assert.notEqual(a.priv,key);assert.notEqual(a.account.address,address);globalThis.location={origin:'https://other.example'};assert.notEqual((await walletLogin(provider)).priv,a.priv);wrong=true;await assert.rejects(walletLogin(provider),/mismatch/);}finally{globalThis.location=original;}
});
test('Passkey PRF absence never stores an unwrapped identity',async()=>{
 const windowBefore=globalThis.window, navigatorBefore=Object.getOwnPropertyDescriptor(globalThis,'navigator'),locationBefore=globalThis.location;
 const before=localStorage.getItem('keychat.v2.vault');
 try{globalThis.window={PublicKeyCredential:class{}};globalThis.location={hostname:'localhost'};Object.defineProperty(globalThis,'navigator',{configurable:true,value:{credentials:{create:async()=>({getClientExtensionResults:()=>({prf:{enabled:false}})})}}});await assert.rejects(createVault(newPrivateKey(),'passkey'),/PRF is not supported/);assert.equal(localStorage.getItem('keychat.v2.vault'),before);}
 finally{globalThis.window=windowBefore;globalThis.location=locationBefore;if(navigatorBefore)Object.defineProperty(globalThis,'navigator',navigatorBefore);else delete globalThis.navigator;}
});
test('service quota survives Gate reconstruction and expires independently of admission window',async()=>{
 const {Gate}=await import('../src/worker.js');const values=new Map();let alarm;
 const storage={get:async k=>values.get(k),put:async(k,v)=>values.set(k,structuredClone(v)),transaction:async fn=>fn(storage),getAlarm:async()=>alarm,setAlarm:async n=>alarm=n,list:async()=>values,delete:async k=>values.delete(k)};
 const state={storage},req=new Request('https://internal/check?key=account-file&quota=file');let gate=new Gate(state);
 for(let n=0;n<20;n++)assert.equal((await gate.fetch(req)).status,200);
 gate=new Gate(state);assert.equal((await gate.fetch(req)).status,429);assert.ok(values.get('account-file').expires>Date.now()+3500000);
 values.get('account-file').at-=3600001;assert.equal((await gate.fetch(req)).status,200);
});
