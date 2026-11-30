import { random, b64, unb64, aesKey, enc } from './crypto.js';
import { LIMITS, idOK } from '../shared/protocol.js';
export async function uploadFile(conv,file) {
  if (file.size > LIMITS.maxFile) throw new Error('Maximum attachment size is 10 MiB');
  const permit = await conv.sock.request('file');
  const raw = new Uint8Array(await file.arrayBuffer());
  const padded = new Uint8Array(Math.ceil((raw.length+4)/4096)*4096); new DataView(padded.buffer).setUint32(0,raw.length); padded.set(raw,4);
  const secret = random(32), iv = random(12);
  const encrypted = await crypto.subtle.encrypt({ name:'AES-GCM',iv,additionalData:enc.encode('keychat-v2/file/'+permit.id) },await aesKey(secret),padded);
  const r = await fetch('/api/v2/file/'+permit.id,{ method:'PUT',headers:{ Authorization:'Bearer '+permit.permit,'Content-Type':'application/octet-stream' },body:encrypted });
  if (!r.ok) throw new Error('Attachment upload failed');
  return { type:'file',fileId:permit.id,key:b64(secret),iv:b64(iv),name:file.name.slice(0,200),size:file.size,mime:file.type,expires:permit.expires };
}
export async function downloadFile(m) {
  if (!idOK(m.fileId) || unb64(m.key).length !== 32 || unb64(m.iv).length !== 12) throw new Error('Invalid attachment');
  if (m.expires <= Date.now()) throw new Error('Attachment expired');
  const r = await fetch('/api/v2/file/'+m.fileId); if (!r.ok) throw new Error('Attachment expired or unavailable');
  if (Number(r.headers.get('Content-Length')) > LIMITS.maxFile+4096+16) throw new Error('Invalid attachment size');
  const ct = await r.arrayBuffer(); if (ct.byteLength > LIMITS.maxFile+4096+16) throw new Error('Invalid attachment size');
  const pt = new Uint8Array(await crypto.subtle.decrypt({ name:'AES-GCM',iv:unb64(m.iv),additionalData:enc.encode('keychat-v2/file/'+m.fileId) },await aesKey(unb64(m.key)),ct));
  const n = new DataView(pt.buffer).getUint32(0); if (n > pt.length-4 || n !== m.size) throw new Error('Invalid attachment length');
  // Always download, never execute or embed arbitrary SVG/HTML from another member.
  const url = URL.createObjectURL(new Blob([pt.slice(4,4+n)],{ type:'application/octet-stream' }));
  const a = document.createElement('a'); a.href = url; a.download = m.name || 'attachment'; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
}
