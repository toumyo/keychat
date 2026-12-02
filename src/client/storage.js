import { random, encrypt, decrypt, aesKey, digest } from './crypto.js';
import { hex, unhex } from '../shared/eth.js';
const DATABASE = 'keychat-local-v1';
const WRAP = 'keychat.v2.storage-key';
const LEGACY = 'keychat.v2.state';
let database;
function db() {
  if (!globalThis.indexedDB) return Promise.reject(new Error('Encrypted storage is unavailable'));
  return database ||= new Promise((resolve,reject)=>{
    const request = indexedDB.open(DATABASE,1);
    request.onupgradeneeded = ()=>request.result.createObjectStore('snapshots');
    request.onsuccess = ()=>{ request.result.onversionchange = ()=>{request.result.close();database=null;};resolve(request.result); };
    request.onerror = ()=>{database=null;reject(request.error);};
  });
}
async function transaction(mode,operation) {
  const database = await db();
  return new Promise((resolve,reject)=>{
    const tx = database.transaction('snapshots',mode), request = operation(tx.objectStore('snapshots'));
    tx.oncomplete = ()=>resolve(request?.result);
    tx.onabort = tx.onerror = ()=>reject(tx.error || new Error('Local storage transaction failed'));
  });
}
async function storageKey(vaultKey) {
  const saved = localStorage.getItem(WRAP);
  if (saved) { const envelope=JSON.parse(saved);return {id:envelope.id,key:await aesKey(unhex(await decrypt(vaultKey,envelope.iv,envelope.ct,'keychat-v2/storage-key/'+envelope.id)))}; }
  const raw=random(32),id=digest(random(32)),sealed=await encrypt(vaultKey,hex(raw),'keychat-v2/storage-key/'+id),key=await aesKey(raw);raw.fill(0);
  localStorage.setItem(WRAP,JSON.stringify({id,...sealed}));return {id,key};
}
export async function writeSnapshot(vaultKey,value) {
  // One authenticated snapshot atomically commits ratchets, outbox and optional history.
  if (!globalThis.indexedDB && typeof window === 'undefined') { localStorage.setItem(LEGACY,JSON.stringify(await encrypt(vaultKey,JSON.stringify(value),'keychat-v2/local-state')));return; }
  const {id,key}=await storageKey(vaultKey);
  const sealed=await encrypt(key,JSON.stringify(value),'keychat-v2/snapshot/'+id);
  await transaction('readwrite',store=>store.put({v:1,...sealed},id));
  localStorage.removeItem(LEGACY);
}
export async function readSnapshot(vaultKey) {
  const wrapped=localStorage.getItem(WRAP);
  if (wrapped) {
    const {id,key}=await storageKey(vaultKey),sealed=await transaction('readonly',store=>store.get(id));
    if (!sealed) throw new Error('Saved session storage is missing; restore your identity in a new session');
    return JSON.parse(await decrypt(key,sealed.iv,sealed.ct,'keychat-v2/snapshot/'+id));
  }
  const legacy=localStorage.getItem(LEGACY);if(!legacy)return null;
  const d=JSON.parse(legacy),value=JSON.parse(await decrypt(vaultKey,d.iv,d.ct,'keychat-v2/local-state'));
  await writeSnapshot(vaultKey,value);return value;
}
export async function clearSnapshots() {
  if (globalThis.indexedDB) await transaction('readwrite',store=>store.clear());
  localStorage.removeItem(WRAP);localStorage.removeItem(LEGACY);
}
