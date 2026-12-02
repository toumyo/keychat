import { FILE_MAX_PARTS,FILE_MAX_CIPHER_PART,boundedBody } from './shared/file-parts.js';
import { sha256 } from '@noble/hashes/sha256';
import { hex } from './shared/eth.js';
import { LIMITS } from './shared/protocol.js';
const enc = new TextEncoder();
const base64url = b => btoa(String.fromCharCode(...b)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
export const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
export const token = () => [...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0')).join('');
export async function turnstile(request, env, tokenValue, action) {
  const u = new URL(request.url);
  if (env.LOCAL_DEV === 'true' && ['localhost','127.0.0.1'].includes(u.hostname)) return true;
  if (!env.TURNSTILE_SECRET_KEY || typeof tokenValue !== 'string' || tokenValue.length > 2048) return false;
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method:'POST', body: JSON.stringify({ secret: env.TURNSTILE_SECRET_KEY, response: tokenValue, remoteip: request.headers.get('CF-Connecting-IP') }), headers: { 'Content-Type':'application/json' }, signal: AbortSignal.timeout(8000) });
    const v = await r.json(); return v.success === true && v.hostname === u.hostname && v.action === action;
  } catch { return false; }
}
export function validPushEndpoint(value) {
  try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password && !u.port && ['fcm.googleapis.com','updates.push.services.mozilla.com','push.services.mozilla.com','web.push.apple.com'].includes(u.hostname) && value.length < 2048; } catch { return false; }
}
export async function sendPush(endpoint, env) {
  if (!validPushEndpoint(endpoint) || !env.VAPID_PRIVATE_JWK || !env.VAPID_PUBLIC_KEY) throw new Error('Push unavailable');
  const now = Math.floor(Date.now()/1000);
  const body = { aud: new URL(endpoint).origin, exp: now + 3600, sub: env.VAPID_SUBJECT };
  if (!/^(mailto:|https:\/\/)/.test(body.sub || '')) throw new Error('Missing VAPID subject');
  const unsigned = base64url(enc.encode(JSON.stringify({ typ:'JWT', alg:'ES256' }))) + '.' + base64url(enc.encode(JSON.stringify(body)));
  const key = await crypto.subtle.importKey('jwk', JSON.parse(env.VAPID_PRIVATE_JWK), { name:'ECDSA', namedCurve:'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name:'ECDSA', hash:'SHA-256' }, key, enc.encode(unsigned));
  // Payloadless push: no sender, room, message, or key is sent to the push provider.
  return fetch(endpoint, { method:'POST', headers:{ TTL:'86400', Urgency:'normal', Authorization:`vapid t=${unsigned}.${base64url(new Uint8Array(sig))}, k=${env.VAPID_PUBLIC_KEY}` }, redirect:'error', signal:AbortSignal.timeout(8000) });
}
export async function iceServers(env) {
  if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return { iceServers:[{ urls:'stun:stun.cloudflare.com:3478' }] };
  const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(env.TURN_KEY_ID)}/credentials/generate-ice-servers`, { method:'POST', headers:{ Authorization:`Bearer ${env.TURN_KEY_API_TOKEN}`, 'Content-Type':'application/json' }, body:JSON.stringify({ ttl:3600 }), signal:AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('TURN unavailable'); const body = await r.json(); return { iceServers:body.iceServers };
}
export class FileObject {
  constructor(state, env) { this.state = state; this.env = env; this.tail = Promise.resolve(); }
  fetch(request) { const task = this.tail.then(()=>this.handle(request)); this.tail = task.catch(()=>{}); return task; }
  async handle(request) {
    const url = new URL(request.url), action = url.searchParams.get('action');
    if (action === 'prepare') {
      if (!this.env.FILES_BUCKET) return json({ error:'Files not configured' },503);
      const id = url.searchParams.get('id'), permit = token(), expires = Date.now()+LIMITS.ttl;
      const count=url.searchParams.has('parts')?Number(url.searchParams.get('parts')):null;
      if(count!==null&&(!Number.isInteger(count)||count<1||count>FILE_MAX_PARTS))return json({error:'Invalid part count'},400);
      await this.state.storage.put('file',{ id, permit, expires, uploaded:false,...(count===null?{}:{count,parts:{}}) });
      await this.state.storage.setAlarm(expires);
      return json({ id, permit, expires });
    }
    const f = await this.state.storage.get('file');
    if (!f || f.expires <= Date.now()) return json({ error:'Expired file' },404);
    if(f.count){
      const authorized=request.headers.get('Authorization')==='Bearer '+f.permit;
      if(action==='status'&&request.method==='GET')return authorized?json({expires:f.expires,complete:f.uploaded,parts:f.parts}):json({error:'Invalid upload permit'},403);
      if(action==='complete'&&request.method==='POST'){
        if(!authorized)return json({error:'Invalid upload permit'},403);
        if(Object.keys(f.parts).length!==f.count)return json({error:'Missing parts'},409);
        await this.state.storage.put('file',{...f,uploaded:true});return json({ok:true});
      }
      const index=Number(url.searchParams.get('index'));if(!url.searchParams.has('index')||!Number.isInteger(index)||index<0||index>=f.count)return json({error:'Invalid part'},400);
      const key=f.id+'/part-'+index;
      if(action==='part-upload'&&request.method==='PUT'){
        if(!authorized)return json({error:'Invalid upload permit'},403);
        const n=Number(request.headers.get('Content-Length'));if(!Number.isInteger(n)||n<16||n>FILE_MAX_CIPHER_PART)return json({error:'Invalid size'},413);
        let bytes;try{bytes=await boundedBody(request,n);}catch{return json({error:'Invalid size'},413);}if(bytes.length!==n)return json({error:'Invalid size'},400);
        const hash=hex(sha256(bytes));if(f.parts[index])return f.parts[index].hash===hash?json({ok:true}):json({error:'Part is immutable'},409);
        if(f.uploaded)return json({error:'Upload complete'},409);
        await this.env.FILES_BUCKET.put(key,bytes,{customMetadata:{expires:String(f.expires)},httpMetadata:{contentType:'application/octet-stream'}});
        await this.state.storage.put('file',{...f,parts:{...f.parts,[index]:{hash,size:n}}});return json({ok:true});
      }
      if(action==='part-download'&&request.method==='GET'&&f.uploaded){const object=await this.env.FILES_BUCKET.get(key);if(!object)return json({error:'Not found'},404);return new Response(object.body,{headers:{'Content-Type':'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Disposition':'attachment'}});}
      return json({error:'Not found'},404);
    }
    if (action === 'upload' && request.method === 'PUT') {
      if (request.headers.get('Authorization') !== 'Bearer '+f.permit || f.uploaded) return json({ error:'Invalid upload permit' },403);
      const n = Number(request.headers.get('Content-Length'));
      if (!Number.isInteger(n) || n < 16 || n > LIMITS.maxFile + 8192) return json({ error:'File too large' },413);
      let bytes;try{bytes=await boundedBody(request,n);}catch{return json({error:'Invalid size'},413);} if (bytes.byteLength !== n) return json({ error:'Invalid size' },400);
      await this.env.FILES_BUCKET.put(f.id,bytes,{ customMetadata:{ expires:String(f.expires) }, httpMetadata:{ contentType:'application/octet-stream' } });
      await this.state.storage.put('file',{ ...f, uploaded:true, permit:null }); return json({ ok:true });
    }
    if (action === 'download' && request.method === 'GET' && f.uploaded) {
      const o = await this.env.FILES_BUCKET.get(f.id); if (!o) return json({ error:'Not found' },404);
      return new Response(o.body,{ headers:{ 'Content-Type':'application/octet-stream','Cache-Control':'no-store','Content-Disposition':'attachment','X-Content-Type-Options':'nosniff' } });
    }
    return json({ error:'Not found' },404);
  }
  alarm() { const task = this.tail.then(()=>this.expire()); this.tail = task.catch(()=>{}); return task; }
  async expire() { const f = await this.state.storage.get('file'); if(f?.count){for(let i=0;i<f.count;i++)await this.env.FILES_BUCKET?.delete(f.id+'/part-'+i);}else if(f)await this.env.FILES_BUCKET?.delete(f.id); await this.state.storage.deleteAll(); }
}
