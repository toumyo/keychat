import {FILE_PART_SIZE,FILE_MAX_CIPHER_PART,filePartAAD,boundedBody} from '../shared/file-parts.js';
import {LIMITS,idOK} from '../shared/protocol.js';
import {random,b64,unb64,aesKey,enc,digest} from './crypto.js';
const cancelled=signal=>{if(signal?.aborted)throw new DOMException('Cancelled','AbortError');};
function validManifest(m){
 if(!idOK(m.fileId)||!Number.isSafeInteger(m.size)||m.size<0||m.size>LIMITS.maxFile||!Number.isFinite(m.expires)||m.expires<=Date.now()||typeof m.key!=='string'||m.key.length!==44||typeof m.iv!=='string'||m.iv.length!==12||unb64(m.key).length!==32||unb64(m.iv).length!==8)throw new Error('Invalid or expired upload');
 return Math.max(1,Math.ceil(m.size/FILE_PART_SIZE));
}
function nonce(prefix,index){const iv=new Uint8Array(12);iv.set(unb64(prefix));new DataView(iv.buffer).setUint32(8,index);return iv;}
export async function encryptPart(raw,manifest,index){
 const count=validManifest(manifest);if(!Number.isInteger(index)||index<0||index>=count||raw.length!==manifest.size||manifest.originalHash!==digest(raw))throw new Error('Invalid attachment part');
 const piece=raw.subarray(index*FILE_PART_SIZE,(index+1)*FILE_PART_SIZE),padded=new Uint8Array(Math.ceil((piece.length+4)/4096)*4096);new DataView(padded.buffer).setUint32(0,piece.length);padded.set(piece,4);
 try{return new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce(manifest.iv,index),additionalData:enc.encode(filePartAAD(manifest.fileId,index,count,manifest.size))},await aesKey(unb64(manifest.key)),padded));}finally{padded.fill(0);}
}
export async function decryptPart(cipher,manifest,index){
 const count=validManifest(manifest);if(!Number.isInteger(index)||index<0||index>=count||cipher.length>FILE_MAX_CIPHER_PART||!Array.isArray(manifest.parts)||manifest.parts.length!==count||digest(cipher)!==manifest.parts[index])throw new Error('Attachment part authentication failed');
 let raw;try{raw=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:nonce(manifest.iv,index),additionalData:enc.encode(filePartAAD(manifest.fileId,index,count,manifest.size))},await aesKey(unb64(manifest.key)),cipher));}catch{throw new Error('Attachment part authentication failed');}
 try{const expected=Math.min(FILE_PART_SIZE,manifest.size-index*FILE_PART_SIZE);if(raw.length<4||raw.length%4096||new DataView(raw.buffer).getUint32(0)!==expected||expected>raw.length-4||raw.subarray(expected+4).some(b=>b!==0))throw new Error('Invalid attachment length');return raw.slice(4,4+expected);}finally{raw.fill(0);}
}
export async function uploadParts(conv,file,options={}){
 if(file.size>LIMITS.maxFile)throw new Error('Maximum attachment size is 10 MiB');cancelled(options.signal);options.onProgress?.({phase:'Encrypting attachment…',loaded:0,total:0});const raw=new Uint8Array(await file.arrayBuffer());
 try{
  cancelled(options.signal);let plan=options.resume;const originalHash=digest(raw),count=Math.max(1,Math.ceil(file.size/FILE_PART_SIZE));
  if(plan){validManifest(plan);if(plan.originalHash!==originalHash||plan.size!==file.size||!idOK(plan.permit))throw new Error('Choose the exact original file to resume');}
  else{const permit=await conv.sock.request('file',{parts:count});cancelled(options.signal);plan={format:'parts-v1',fileId:permit.id,permit:permit.permit,expires:permit.expires,key:b64(random(32)),iv:b64(random(8)),size:file.size,name:file.name.slice(0,200),mime:file.type,originalHash};await options.savePlan(plan);}
  cancelled(options.signal);const authorization={Authorization:'Bearer '+plan.permit};const status=await fetch('/api/v2/file/'+plan.fileId+'/status',{headers:authorization,signal:options.signal});if(!status.ok)throw new Error('Invalid or expired upload');const saved=JSON.parse(new TextDecoder().decode(await boundedBody(status,4096))),hashes=[];
  for(let index=0;index<count;index++){
   cancelled(options.signal);const cipher=await encryptPart(raw,plan,index),hash=digest(cipher);hashes.push(hash);cancelled(options.signal);
   options.onProgress?.({phase:'Uploading encrypted attachment',loaded:index,total:count});
   if(saved.parts?.[index]?.hash!==hash){const response=await fetch('/api/v2/file/'+plan.fileId+'/parts/'+index,{method:'PUT',headers:{...authorization,'Content-Type':'application/octet-stream'},body:cipher,signal:options.signal});if(!response.ok)throw new Error('Attachment upload failed');}
   options.onProgress?.({phase:'Uploading encrypted attachment',loaded:index+1,total:count});
  }
  const completed=await fetch('/api/v2/file/'+plan.fileId+'/complete',{method:'POST',headers:authorization,signal:options.signal});if(!completed.ok)throw new Error('Attachment upload failed');cancelled(options.signal);
  return {type:'file',format:plan.format,fileId:plan.fileId,key:plan.key,iv:plan.iv,size:plan.size,name:plan.name,mime:plan.mime,expires:plan.expires,parts:hashes,mid:plan.fileId.slice(0,32)};
 }finally{raw.fill(0);}
}
export async function readFileParts(m,options={}){
 const count=validManifest(m);if(!Array.isArray(m.parts)||m.parts.length!==count||!m.parts.every(idOK))throw new Error('Invalid attachment manifest');const raw=new Uint8Array(m.size);
 try{for(let i=0;i<count;i++){cancelled(options.signal);options.onProgress?.({phase:'Downloading encrypted attachment',loaded:i,total:count});const r=await fetch('/api/v2/file/'+m.fileId+'/parts/'+i,{signal:options.signal});if(!r.ok)throw new Error('Attachment expired or unavailable');const cipher=await boundedBody(r,FILE_MAX_CIPHER_PART);cancelled(options.signal);const part=await decryptPart(cipher,m,i);raw.set(part,i*FILE_PART_SIZE);part.fill(0);options.onProgress?.({phase:'Downloading encrypted attachment',loaded:i+1,total:count});}cancelled(options.signal);return raw;}catch(error){raw.fill(0);throw error;}
}
