import {sha256} from '@noble/hashes/sha256';
import {isAddress,toChecksum,hex,recoverPersonal} from './eth.js';
import {canonical,signedText,sidOK} from './protocol.js';
export const MAX_ROLE_CHANGES=64;
export const initialRoles=owner=>({version:0,owner,admins:[]});
export const roleDigest=roles=>hex(sha256(new TextEncoder().encode(canonical(roles))));
export const roleMessage=(host,room,change)=>signedText('group-roles',host,room,change);
export const canRemoveMember=(roles,actor,target)=>actor!==target&&target!==roles.owner&&!roles.admins.includes(target)&&(actor===roles.owner||roles.admins.includes(actor));
export function applyRoleChange(roles,actor,change){
 if(actor!==roles.owner)throw new Error('Only the group owner can change roles');
 if(!change||canonical(Object.keys(change).sort())!==canonical(['action','id','previous','target','ts','version']))throw new Error('Invalid role change');
 if(!Number.isSafeInteger(change.ts)||!sidOK(change.id)||!isAddress(change.target)||toChecksum(change.target)!==change.target)throw new Error('Invalid role change');
 if(change.version!==roles.version||change.previous!==roleDigest(roles))throw new Error('Group roles changed; refresh and retry');
 if(roles.version>=MAX_ROLE_CHANGES)throw new Error('Group role history limit reached');
 const next=structuredClone(roles),target=change.target;
 if(target===roles.owner)throw new Error('Choose another group member');
 if(change.action==='grant'){
  if(next.admins.includes(target))throw new Error('Already a group administrator');
  if(next.admins.length>=8)throw new Error('Group administrator limit reached');
  next.admins.push(target);next.admins.sort();
 }else if(change.action==='revoke'){
  if(!next.admins.includes(target))throw new Error('Not a group administrator');
  next.admins=next.admins.filter(a=>a!==target);
 }else if(change.action==='transfer'){
  next.owner=target;next.admins=next.admins.filter(a=>a!==target);
 }else throw new Error('Invalid role change');
 next.version++;return next;
}
// A returning client pins its last verified state; a first join trusts the initial owner.
export function verifyRoleHistory(bundle,host,room,known=null){
 if(!bundle||!isAddress(bundle.genesis)||!Array.isArray(bundle.changes)||bundle.changes.length>MAX_ROLE_CHANGES)throw new Error('Invalid group role history');
 let roles=initialRoles(bundle.genesis),matched=!known;
 if(known?.version===0)matched=roleDigest(known)===roleDigest(roles);
 for(const entry of bundle.changes){
  const actor=recoverPersonal(roleMessage(host,room,entry.change),entry.sig).address;
  roles=applyRoleChange(roles,actor,entry.change);
  if(known&&roles.version===known.version)matched=roleDigest(known)===roleDigest(roles);
 }
 if(!matched)throw new Error('Group role history does not match saved state');
 return roles;
}
