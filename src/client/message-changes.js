import {sidOK,LIMITS} from '../shared/protocol.js';
import {enc} from './crypto.js';
export const changeKey=(from,target)=>from+':'+target;
export function applyMessageChange(message,change){
 if(!change)return;
 if(change.action==='retract'){
  message.retracted=true;message.type='text';message.text='';
  for(const key of ['fileId','key','iv','mime','name','size','voice','replyTo','reactions'])delete message[key];
 }else if(!message.retracted&&message.type==='text'){message.text=change.text;message.edited=true;}
 message.editRevision=change.revision;
}
export function acceptMessageChange(changes,messages,from,payload,ts){
 if(!['edit','retract'].includes(payload.type)||!sidOK(payload.target)||!sidOK(payload.mid)||!Number.isSafeInteger(payload.revision)||payload.revision<1||payload.revision>1000000)return false;
 if(payload.type==='edit'&&(typeof payload.text!=='string'||!payload.text.trim()||enc.encode(payload.text).length>LIMITS.maxPlain))return false;
 const key=changeKey(from,payload.target),current=changes.get(key);
 // A retraction is terminal. Concurrent revisions use the authenticated operation ID as tie-breaker.
 if(current&&(current.action==='retract'||payload.type!=='retract'&&(payload.revision<current.revision||payload.revision===current.revision&&payload.mid<=current.id)))return false;
 const change={id:payload.mid,action:payload.type,revision:payload.revision,ts,...(payload.type==='edit'?{text:payload.text}:{})};
 changes.delete(key);changes.set(key,change);while(changes.size>1000)changes.delete(changes.keys().next().value);
 const message=messages.find(m=>m.id===payload.target&&m.from===from);if(message)applyMessageChange(message,change);return true;
}
