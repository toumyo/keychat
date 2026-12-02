import {isAddress,toChecksum} from './eth.js';
import {signedText} from './protocol.js';
export const groupChangeMessage=(host,room,change)=>signedText('group-change',host,room,change);
export const defaultGroupPolicy=owner=>({version:0,owner,admins:[],admission:'open',approved:[owner]});
export const canManageGroup=(policy,address)=>policy.owner===address||policy.admins.includes(address);
export function applyGroupChange(policy,actor,change,members){
 if(!canManageGroup(policy,actor))throw new Error('Group manager permission required');
 if(change.version!==policy.version)throw new Error('Group policy changed; refresh and retry');
 const next=structuredClone(policy),target=isAddress(change.target)?toChecksum(change.target):null;
 if(change.action==='admission'){
  if(!['open','approval'].includes(change.value))throw new Error('Invalid group policy');next.admission=change.value;
  if(change.value==='approval')next.approved=[...new Set([...next.approved,...members])];
 }else if(change.action==='approve'){
  if(!target)throw new Error('Invalid group target');next.approved=[...new Set([...next.approved,target])];
 }else if(change.action==='reject'){
  if(!target)throw new Error('Invalid group target');
 }else if(['admin','remove-admin','transfer'].includes(change.action)){
  if(actor!==policy.owner)throw new Error('Only the group owner can change roles');
  if(!target||target===policy.owner||!members.includes(target))throw new Error('Choose a current group member');
  if(change.action==='admin')next.admins=[...new Set([...next.admins,target])];
  if(change.action==='remove-admin')next.admins=next.admins.filter(a=>a!==target);
  if(change.action==='transfer'){next.owner=target;next.admins=next.admins.filter(a=>a!==target);next.approved=[...new Set([...next.approved,target])];}
 }else throw new Error('Invalid group action');
 if(next.admins.length>8||next.approved.length>128)throw new Error('Group policy limit reached');next.version++;return next;
}
