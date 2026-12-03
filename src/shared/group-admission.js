import {sha256} from '@noble/hashes/sha256';
import {hex,isAddress,toChecksum,recoverPersonal} from './eth.js';
import {canonical,signedText,sidOK} from './protocol.js';
import {initialRoles,applyRoleChange,verifyRoleHistory} from './group-roles.js';
import {MAX_ADMISSION_CHANGES,decodeAdmissionHistory} from './admission-codec.js';
export {MAX_ADMISSION_CHANGES};
export const managesGroup=(roles,address)=>roles.owner===address||roles.admins.includes(address);
export const initialAdmission=(owner,mode='open')=>({version:0,mode,approved:[owner],roleVersion:0});
export const admissionDigest=state=>hex(sha256(new TextEncoder().encode(canonical(state))));
export const admissionMessage=(host,room,change)=>signedText('group-admission',host,room,change);
export const admitted=(state,roles,address)=>state.mode==='open'||managesGroup(roles,address)||state.approved.includes(address);
export function applyAdmissionChange(state,roles,actor,change){
 if(!managesGroup(roles,actor))throw new Error('Group manager permission required');
 const fields=['action','id','members','mode','previous','roleVersion','target','ts','version'];
 if(!change||canonical(Object.keys(change).sort())!==canonical(fields)||!sidOK(change.id)||!Number.isSafeInteger(change.ts))throw new Error('Invalid admission change');
 if(change.version!==state.version||change.previous!==admissionDigest(state)||change.roleVersion!==roles.version||change.roleVersion<state.roleVersion)throw new Error('Group approval changed; refresh and retry');
 if(state.version>=MAX_ADMISSION_CHANGES)throw new Error('Group approval history limit reached');
 const next=structuredClone(state);
 if(change.action==='mode'){
  if(actor!==roles.owner)throw new Error('Only the group owner can change admission');
  if(!['open','approval','invite'].includes(change.mode)||change.target!==null||!Array.isArray(change.members)||change.members.length>32||!change.members.every(a=>isAddress(a)&&toChecksum(a)===a)||new Set(change.members).size!==change.members.length)throw new Error('Invalid admission change');
  next.mode=change.mode;
  if(next.mode!=='open')next.approved=[...new Set([...next.approved,...change.members,roles.owner,...roles.admins])].sort();
 }else if(['approve','reject','invite','revoke'].includes(change.action)){
  if(!['approval','invite'].includes(state.mode)||(state.mode==='invite'&&['approve','reject'].includes(change.action))||change.mode!==null||!Array.isArray(change.members)||change.members.length||!isAddress(change.target)||toChecksum(change.target)!==change.target)throw new Error('Invalid admission change');
  if(change.action==='invite'&&(state.approved.includes(change.target)||managesGroup(roles,change.target)))throw new Error('Identity already approved');
  if(change.action==='revoke'){
   if(!state.approved.includes(change.target)||managesGroup(roles,change.target))throw new Error('Approval cannot be revoked');
   next.approved=next.approved.filter(address=>address!==change.target);
  }
  if(['approve','invite'].includes(change.action))next.approved=[...new Set([...next.approved,change.target])].sort();
 }else throw new Error('Invalid admission change');
 if(next.approved.length>128)throw new Error('Group approval limit reached');
 next.version++;next.roleVersion=roles.version;return next;
}
export function verifyAdmissionHistory(history,roleHistory,host,room,known=null){
 history=decodeAdmissionHistory(history);
 if(!history||!['open','approval'].includes(history.mode)||!Array.isArray(history.changes)||history.changes.length>MAX_ADMISSION_CHANGES)throw new Error('Invalid group approval history');
 verifyRoleHistory(roleHistory,host,room);
 const roleStates=[initialRoles(roleHistory.genesis)];
 for(const entry of roleHistory.changes){const last=roleStates.at(-1);roleStates.push(applyRoleChange(last,last.owner,entry.change));}
 let state=initialAdmission(roleHistory.genesis,history.mode),matched=!known||known.version===0&&admissionDigest(known)===admissionDigest(state);
 for(const entry of history.changes){
  const roles=roleStates[entry.change?.roleVersion];if(!roles)throw new Error('Invalid approval role version');
  const actor=recoverPersonal(admissionMessage(host,room,entry.change),entry.sig).address;
  state=applyAdmissionChange(state,roles,actor,entry.change);
  if(known&&state.version===known.version)matched=admissionDigest(known)===admissionDigest(state);
 }
 if(!matched)throw new Error('Group approval history does not match saved state');
 return state;
}
