import {readFileParts} from './file-parts.js';
import { random, b64, unb64, aesKey, enc } from './crypto.js';
import { LIMITS, idOK } from '../shared/protocol.js';
const MAX_CIPHER=LIMITS.maxFile+4096+16;
export function checkCancelled(signal){if(signal?.aborted)throw new DOMException('Cancelled','AbortError');}
function progress(options,phase,loaded=0,total=0){checkCancelled(options.signal);options.onProgress?.({phase,loaded,total});}
function uploadCiphertext(id,permit,body,options){
 return new Promise((resolve,reject)=>{
  checkCancelled(options.signal);const xhr=new XMLHttpRequest();let done=false;
  const finish=error=>{if(done)return;done=true;options.signal?.removeEventListener('abort',abort);error?reject(error):resolve();};
  const abort=()=>{xhr.abort();finish(new DOMException('Cancelled','AbortError'));};
  xhr.upload.onprogress=e=>{if(!options.signal?.aborted)options.onProgress?.({phase:'Uploading encrypted attachment',loaded:e.loaded,total:e.lengthComputable?e.total:body.byteLength});};
  xhr.onload=()=>finish(xhr.status>=200&&xhr.status<300?null:new Error('Attachment upload failed'));
  xhr.onerror=()=>finish(new Error('Attachment upload failed'));xhr.ontimeout=()=>finish(new Error('Attachment transfer timed out'));xhr.onabort=()=>finish(new DOMException('Cancelled','AbortError'));
  xhr.open('PUT','/api/v2/file/'+id);xhr.timeout=120000;xhr.setRequestHeader('Authorization','Bearer '+permit);xhr.setRequestHeader('Content-Type','application/octet-stream');
  options.signal?.addEventListener('abort',abort,{once:true});if(options.signal?.aborted)return abort();xhr.send(body);
 });
}
export async function uploadFile(conv,file,options={}) {
 if(file.size>LIMITS.maxFile)throw new Error('Maximum attachment size is 10 MiB');
 progress(options,'Encrypting attachment…');const permit=await conv.sock.request('file');checkCancelled(options.signal);
 const raw=new Uint8Array(await file.arrayBuffer());checkCancelled(options.signal);
 const padded=new Uint8Array(Math.ceil((raw.length+4)/4096)*4096);new DataView(padded.buffer).setUint32(0,raw.length);padded.set(raw,4);
 const secret=random(32),iv=random(12);
 try{
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode('keychat-v2/file/'+permit.id)},await aesKey(secret),padded);
  raw.fill(0);padded.fill(0);progress(options,'Uploading encrypted attachment',0,encrypted.byteLength);
  await uploadCiphertext(permit.id,permit.permit,encrypted,options);checkCancelled(options.signal);
  return {type:'file',fileId:permit.id,key:b64(secret),iv:b64(iv),name:file.name.slice(0,200),size:file.size,mime:file.type,expires:permit.expires};
 }finally{secret.fill(0);raw.fill(0);padded.fill(0);}
}
export async function readAttachment(m,options={}) {
 if(m.format==='parts-v1')return readFileParts(m,options);
 if(!idOK(m.fileId)||unb64(m.key).length!==32||unb64(m.iv).length!==12||!Number.isSafeInteger(m.size)||m.size<0||m.size>LIMITS.maxFile)throw new Error('Invalid attachment');
 if(!Number.isFinite(m.expires)||m.expires<=Date.now())throw new Error('Attachment expired');
 progress(options,'Downloading encrypted attachment');const r=await fetch('/api/v2/file/'+m.fileId,{signal:options.signal});if(!r.ok)throw new Error('Attachment expired or unavailable');
 const total=Number(r.headers.get('Content-Length'))||0;
 if(total>MAX_CIPHER){await r.body?.cancel();throw new Error('Invalid attachment size');}
 const reader=r.body?.getReader();if(!reader)throw new Error('Attachment download failed');
 let size=0;const chunks=[];
 try{while(true){checkCancelled(options.signal);const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_CIPHER)throw new Error('Invalid attachment size');chunks.push(value);progress(options,'Downloading encrypted attachment',size,total);}}
 catch(error){await reader.cancel().catch(()=>{});throw error;}finally{reader.releaseLock();}
 const ct=new Uint8Array(size);let offset=0;for(const chunk of chunks){ct.set(chunk,offset);offset+=chunk.length;}
 progress(options,'Decrypting attachment');let plain;
 try{plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(m.iv),additionalData:enc.encode('keychat-v2/file/'+m.fileId)},await aesKey(unb64(m.key)),ct);}catch{throw new Error('Attachment authentication failed');}
 const pt=new Uint8Array(plain);try{checkCancelled(options.signal);
 if(pt.length<4)throw new Error('Invalid attachment length');const n=new DataView(pt.buffer).getUint32(0);
 if(n>pt.length-4||n!==m.size)throw new Error('Invalid attachment length');
 return pt.slice(4,4+n);}finally{pt.fill(0);}
}
export async function downloadFile(m,options={}) {
 const raw=await readAttachment(m,options);checkCancelled(options.signal);
 const url=URL.createObjectURL(new Blob([raw],{type:'application/octet-stream'}));raw.fill(0);
 const a=document.createElement('a');a.href=url;a.download=m.name||'attachment';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
// Inspect actual bytes before handing a bounded raster image to the browser decoder.
export function imageInfo(raw){
 const d=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);let width,height,mime;
 if(raw.length>=33&&[137,80,78,71,13,10,26,10].every((b,i)=>raw[i]===b)&&d.getUint32(8)===13&&d.getUint32(12)===0x49484452){
  width=d.getUint32(16);height=d.getUint32(20);mime='image/png';
  for(let p=8;p+12<=raw.length;){const n=d.getUint32(p),type=d.getUint32(p+4);if(n>raw.length-p-12)throw new Error('Invalid image');if(type===0x6163544c||p!==8&&type===0x49484452)throw new Error('Image preview supports static PNG and JPEG only');p+=n+12;if(type===0x49454e44)break;}
 }else if(raw.length>=4&&raw[0]===255&&raw[1]===216){
  let p=2;while(p+4<=raw.length&&p<1048576){if(raw[p++]!==255)break;while(p<raw.length&&raw[p]===255)p++;const marker=raw[p++];if(marker===0xda||marker===0xd9)break;if(marker===1||marker>=0xd0&&marker<=0xd7)continue;if(p+2>raw.length)break;const n=d.getUint16(p);if(n<2||p+n>raw.length)break;if([0xc0,0xc2].includes(marker)&&n>=8){height=d.getUint16(p+3);width=d.getUint16(p+5);mime='image/jpeg';break;}p+=n;}
 }
 if(!mime)throw new Error('Image preview supports static PNG and JPEG only');
 if(!width||!height||width>4096||height>4096)throw new Error('Image too large to preview');return {mime,width,height};
}
export const canPreview=m=>['image/png','image/jpeg'].includes(m.mime)||/\.(png|jpe?g)$/i.test(m.name||'');
export async function previewFile(m,options={}){
 const raw=await readAttachment(m,options);try{const info=imageInfo(raw);checkCancelled(options.signal);return {blob:new Blob([raw],{type:info.mime}),...info};}finally{raw.fill(0);}
}
