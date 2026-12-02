import { random,b64,unb64,slowKey,aesKey,encrypt,decrypt,digest } from './crypto.js';
import { isAddress } from '../shared/eth.js';
const MAX_FILE=8*1024*1024,MAX_PLAIN=5*1024*1024,AAD='keychat/history-backup/v1';
const text=(v,n)=>typeof v==='string'&&v.length<=n;
export function historyArchive(address,conversations,now=Date.now()){
 if(!isAddress(address))throw new Error('Invalid backup identity');
 const archive={v:1,address,createdAt:now,conversations:[]};
 for(const c of conversations){
  if(!c.history)continue;
  const messages=c.msgs.filter(m=>m.ts>now-c.retention*86400000&&['text','file'].includes(m.type)).map(m=>({id:m.id,from:m.from,ts:m.ts,type:m.type,...(m.type==='text'?{text:m.text}:{name:m.name,size:m.size})}));
  archive.conversations.push({id:c.id,title:c.title,kind:c.kind,messages});
 }
 return validateArchive(archive);
}
export function validateArchive(value){
 if(!value||value.v!==1||!isAddress(value.address)||!Number.isSafeInteger(value.createdAt)||!Array.isArray(value.conversations)||value.conversations.length>100)throw new Error('Invalid history backup');
 const conversations=[];let count=0;
 for(const c of value.conversations){
  if(!c||!text(c.id,80)||!text(c.title,200)||!['dm','room'].includes(c.kind)||!Array.isArray(c.messages))throw new Error('Invalid history backup');
  const messages=[];
  for(const m of c.messages){
   if(++count>10000||!m||typeof m.id!=='string'||!/^[a-f0-9]{32}$/.test(m.id)||!isAddress(m.from)||!Number.isSafeInteger(m.ts)||m.ts<0||!['text','file'].includes(m.type))throw new Error('Invalid history backup');
   if(m.type==='text'&&!text(m.text,12000)||m.type==='file'&&(!text(m.name,200)||!Number.isSafeInteger(m.size)||m.size<0||m.size>10*1024*1024))throw new Error('Invalid history backup');
   messages.push({id:m.id,from:m.from,ts:m.ts,type:m.type,...(m.type==='text'?{text:m.text}:{name:m.name,size:m.size})});
  }
  conversations.push({id:c.id,title:c.title,kind:c.kind,messages});
 }
 // Reconstruct an allowlisted archive; live keys, outbox and ratchets never cross this boundary.
 const result={v:1,address:value.address,createdAt:value.createdAt,conversations};
 if(new TextEncoder().encode(JSON.stringify(result)).length>MAX_PLAIN)throw new Error('History backup is too large');return result;
}
async function backupKey(password,salt){if(typeof password!=='string'||[...password].length<12)throw new Error('Backup password must have at least 12 characters');const raw=await slowKey(password,salt);try{return await aesKey(raw);}finally{raw.fill(0);}}
export async function sealHistory(value,password){
 const archive=validateArchive(value),salt=random(32),key=await backupKey(password,salt),sealed=await encrypt(key,JSON.stringify(archive),AAD);
 return JSON.stringify({format:'keychat-history',v:1,kdf:'PBKDF2-SHA256-600000',salt:b64(salt),...sealed});
}
export async function openHistory(source,password,address){
 if(typeof source!=='string'||source.length>MAX_FILE)throw new Error('History backup is too large');
 let envelope;try{envelope=JSON.parse(source);}catch{throw new Error('Invalid history backup');}
 if(envelope?.format!=='keychat-history'||envelope.v!==1||envelope.kdf!=='PBKDF2-SHA256-600000'||typeof envelope.salt!=='string'||envelope.salt.length>44||typeof envelope.iv!=='string'||envelope.iv.length>24||typeof envelope.ct!=='string'||envelope.ct.length>MAX_FILE)throw new Error('Invalid history backup');
 let salt;try{salt=unb64(envelope.salt);if(salt.length!==32||unb64(envelope.iv).length!==12)throw 0;}catch{throw new Error('Invalid history backup');}
 const key=await backupKey(password,salt);let value;try{value=JSON.parse(await decrypt(key,envelope.iv,envelope.ct,AAD));}catch{throw new Error('Backup password is wrong or file was modified');}
 const archive=validateArchive(value);if(archive.address.toLowerCase()!==address?.toLowerCase())throw new Error('Sign in with the original identity to import this backup');
 return {id:digest(JSON.stringify(archive)),archive};
}
export const newRecoveryCode=()=>Array.from(random(32),b=>b.toString(16).padStart(2,'0')).join('');
